#pragma once
// ===== الإعدادات التي قد تحتاج إلى تغييرها =====

// شبكة الواي فاي التي يبثها المنطاد (كلمة المرور 8 أحرف على الأقل)
#define WIFI_NAME "Balloon"
#define WIFI_PASS "change-me-123"

// معايرة المايكات: الفرق بين قراءة تطبيق قياس الصوت وقراءة الصفحة
#define CAL_LEFT  0.0f
#define CAL_RIGHT 0.0f

// التتبع التلقائي
#define DEFAULT_LIMIT 65    // لا تتحرك الكاميرا إلا إذا تجاوز الصوت هذا الحد (dB)
#define MIN_DIFF      2.0f  // أقل فرق بين المايكين يعد اتجاهًا
#define DEG_PER_DB    8.0f  // كم درجة تلتف الكاميرا لكل 1 dB فرق
#define PAN_SIGN      1     // اجعلها -1 إذا التفتت الكاميرا عكس الصوت

// حدود المحركات بالدرجات
#define PAN_MIN  10
#define PAN_MAX  170
#define TILT_MIN 40
#define TILT_MAX 140

// ===== التوصيل: لوحة ESP32-S3-WROOM CAM (N16R8) =====
#define PIN_MIC_SCK  41   // SCK للمايكين معًا
#define PIN_MIC_WS   42   // WS للمايكين معًا
#define PIN_MIC_SD   2    // SD للمايكين معًا
#define PIN_PAN      21   // إشارة محرك يمين/يسار
#define PIN_TILT     47   // إشارة محرك أعلى/أسفل
