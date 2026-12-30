// منطاد المراقبة: كاميرا + محركان + مايكان لقياس شدة الصوت
// لا يُسجَّل الصوت ولا يُرسل: تُحسب شدته فقط ثم تُهمل العينات.
#include <WiFi.h>
#include <ESP_I2S.h>
#include "esp_camera.h"
#include "esp_http_server.h"
#include "config.h"
#include "page.h"

I2SClass mics;
volatile float dbLeft = 0, dbRight = 0;
volatile int pan = 90, tilt = 90, limitDb = DEFAULT_LIMIT;
volatile bool autoTrack = false;

// ---------- المحركات ----------
void servoWrite(int pin, int deg) {
  int us = map(deg, 0, 180, 500, 2400);           // عرض النبضة
  ledcWrite(pin, (uint32_t)us * 16383 / 20000);   // دورة 20ms بدقة 14 بت
}

// ---------- الكاميرا ----------
bool startCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_7;  // بعيدًا عن مؤقت المحركات
  c.ledc_timer = LEDC_TIMER_3;
  c.pin_d0 = 11; c.pin_d1 = 9;  c.pin_d2 = 8;  c.pin_d3 = 10;
  c.pin_d4 = 12; c.pin_d5 = 18; c.pin_d6 = 17; c.pin_d7 = 16;
  c.pin_xclk = 15; c.pin_pclk = 13; c.pin_vsync = 6; c.pin_href = 7;
  c.pin_sccb_sda = 4; c.pin_sccb_scl = 5;
  c.pin_pwdn = -1; c.pin_reset = -1;
  c.xclk_freq_hz = 20000000;
  c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_VGA;
  c.jpeg_quality = 12;
  c.fb_count = 2;
  c.fb_location = CAMERA_FB_IN_PSRAM;
  c.grab_mode = CAMERA_GRAB_LATEST;
  return esp_camera_init(&c) == ESP_OK;
}

// ---------- المايكات ----------
// حساسية INMP441: ‏-26 dBFS عند 94 dB، أي أن 0 dBFS = 120 dB
float toDb(double sumSq, double sum, int n, float cal) {
  double mean = sum / n;
  double var = sumSq / n - mean * mean;           // حذف الإزاحة الثابتة
  double rms = sqrt(var > 1 ? var : 1);
  return 20.0 * log10(rms * 1.41421356 / 8388608.0) + 120.0 + cal;
}

void micTask(void *) {
  static int32_t buf[512];                        // 256 عينة لكل مايك
  double sqL = 0, sqR = 0, sL = 0, sR = 0;
  int n = 0;
  for (;;) {
    size_t got = mics.readBytes((char *)buf, sizeof(buf)) / 4;
    if (!got) { vTaskDelay(10); continue; }
    for (size_t i = 0; i + 1 < got; i += 2) {
      double l = buf[i] >> 8, r = buf[i + 1] >> 8;
      sL += l; sR += r; sqL += l * l; sqR += r * r; n++;
    }
    if (n >= 2000) {                              // قراءة جديدة كل 1/8 ثانية
      dbLeft = toDb(sqL, sL, n, CAL_LEFT);
      dbRight = toDb(sqR, sR, n, CAL_RIGHT);
      sqL = sqR = sL = sR = 0; n = 0;
    }
  }
}

// ---------- صفحة التحكم ----------
esp_err_t onPage(httpd_req_t *r) {
  httpd_resp_set_type(r, "text/html; charset=utf-8");
  return httpd_resp_send(r, PAGE, HTTPD_RESP_USE_STRLEN);
}

esp_err_t onState(httpd_req_t *r) {
  char s[128];
  snprintf(s, sizeof(s),
           "{\"l\":%.1f,\"r\":%.1f,\"pan\":%d,\"tilt\":%d,\"auto\":%d,\"limit\":%d}",
           dbLeft, dbRight, pan, tilt, autoTrack ? 1 : 0, limitDb);
  httpd_resp_set_type(r, "application/json");
  return httpd_resp_sendstr(r, s);
}

bool arg(const char *q, const char *k, int &out) {
  char v[8];
  if (httpd_query_key_value(q, k, v, sizeof(v)) != ESP_OK) return false;
  out = atoi(v);
  return true;
}

esp_err_t onSet(httpd_req_t *r) {
  char q[96]; int v;
  if (httpd_req_get_url_query_str(r, q, sizeof(q)) == ESP_OK) {
    if (arg(q, "auto", v)) autoTrack = v;
    if (arg(q, "limit", v)) limitDb = constrain(v, 30, 120);
    if (arg(q, "pan", v)) pan = constrain(v, PAN_MIN, PAN_MAX);
    if (arg(q, "tilt", v)) tilt = constrain(v, TILT_MIN, TILT_MAX);
  }
  return onState(r);
}

esp_err_t onStream(httpd_req_t *r) {
  httpd_resp_set_type(r, "multipart/x-mixed-replace;boundary=frame");
  char h[80];
  for (;;) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) return ESP_FAIL;
    int n = snprintf(h, sizeof(h),
                     "\r\n--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n",
                     (unsigned)fb->len);
    esp_err_t e = httpd_resp_send_chunk(r, h, n);
    if (e == ESP_OK) e = httpd_resp_send_chunk(r, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    if (e != ESP_OK) return e;                    // أُغلقت الصفحة
    delay(40);
  }
}

void route(httpd_handle_t s, const char *path, esp_err_t (*fn)(httpd_req_t *)) {
  httpd_uri_t u = {};
  u.uri = path; u.method = HTTP_GET; u.handler = fn;
  httpd_register_uri_handler(s, &u);
}

void startServers() {
  httpd_handle_t web = NULL, video = NULL;
  httpd_config_t c = HTTPD_DEFAULT_CONFIG();
  if (httpd_start(&web, &c) == ESP_OK) {
    route(web, "/", onPage);
    route(web, "/state", onState);
    route(web, "/set", onSet);
  }
  c.server_port = 81; c.ctrl_port++;              // البث منفصل كي لا يوقف التحكم
  if (httpd_start(&video, &c) == ESP_OK) route(video, "/stream", onStream);
}

void setup() {
  Serial.begin(115200);
  ledcAttachChannel(PIN_PAN, 50, 14, 2);
  ledcAttachChannel(PIN_TILT, 50, 14, 3);
  servoWrite(PIN_PAN, pan);
  servoWrite(PIN_TILT, tilt);

  Serial.println(startCamera() ? "الكاميرا: تعمل" : "الكاميرا: خطأ! تأكد من الكيبل ومن تفعيل OPI PSRAM");

  mics.setPins(PIN_MIC_SCK, PIN_MIC_WS, -1, PIN_MIC_SD);
  if (mics.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_STEREO)) {
    xTaskCreatePinnedToCore(micTask, "mics", 4096, NULL, 2, NULL, 1);
    Serial.println("المايكات: تعمل");
  } else Serial.println("المايكات: خطأ!");

  WiFi.softAP(WIFI_NAME, WIFI_PASS);
  startServers();
  Serial.print("افتح: http://"); Serial.println(WiFi.softAPIP());
}

void loop() {
  static float posPan = 90, posTilt = 90;
  if (autoTrack) {
    float diff = dbRight - dbLeft;
    if (max(dbLeft, dbRight) >= limitDb && fabsf(diff) >= MIN_DIFF)
      pan = constrain((int)(90 + PAN_SIGN * diff * DEG_PER_DB), PAN_MIN, PAN_MAX);
  }
  posPan += (pan - posPan) * 0.15f;               // حركة ناعمة
  posTilt += (tilt - posTilt) * 0.15f;
  servoWrite(PIN_PAN, lroundf(posPan));
  servoWrite(PIN_TILT, lroundf(posTilt));
  delay(20);
}
