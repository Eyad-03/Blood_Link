# BloodLink — ASP.NET Core MVC (.NET 10)

موقع BloodLink: الواجهات (Views) + قاعدة البيانات (SQL Server) + الـ Backend بـ **ASP.NET MVC فقط** وتسجيل الدخول بـ **Cookies**.

## التشغيل في Visual Studio

1. ثبّت SQL Server Express (الـ connection string في `BloodLink/appsettings.json`).
2. افتح `BloodLink.sln` في Visual Studio 2026.
3. اضغط **F5**.

عند التشغيل البرنامج بيعمل الداتابيس تلقائياً (`Database.Migrate()`) وبيضيف حسابات تجريبية:

| Role      | Email                 | Password        |
|-----------|-----------------------|-----------------|
| Admin     | admin@bloodlink.jo    | Admin@123       |
| Hospital  | hospital@alhayat.jo   | Hospital@123    |
| Conference supervisor | conference@bloodlink.jo | Conference@123 |
| Recipient | ahmad@example.com     | Recipient@123   |
| Donor     | lina@example.com (و omar@, zaid@, noor@ … @example.com) | Donor@123 |

## ترتيب المشروع (Model – View – Controller)

```
BloodLink/
  Models/
    Entities/        جداول قاعدة البيانات (User, BloodRequest, ...)
    ViewModels/      بيانات كل صفحة تحولت للطريقة التقليدية (LoginViewModel, DonorRequestsViewModel, ...)
    Forms/           البيانات اللي بيبعثها الجافاسكربت (لسا ما تحولت)
  Views/             الصفحات (.cshtml)
  Controllers/
    AccountController, DonorController, RecipientController, ← بترجّع الصفحات (View)
    ProfileController, HomeController, ...
    HospitalController, HospitalRecordsController,           ← لوحة المستشفى: controller لكل صفحة
    HospitalAppointmentsController, HospitalDonorsController,
    HospitalRequestsController, HospitalAdsController, HallBookingsController
    OnboardingController ← توثيق المستشفى الجديد (قبل موافقة الأدمن)
    HospitalBaseController ← الأب لكل صفحات المستشفى (MyOrgId + أرقام القائمة الجانبية)
    AdminController, AdminUsersController,                   ← لوحة الأدمن
    AdminAccountsController, AdminBookingsController, AdminReportsController
    AdminBaseController    ← الأب لكل صفحات الأدمن (أرقام القائمة الجانبية + الجرس)
    ConferenceController, ConferenceBookingsController,      ← لوحة مشرف القاعات
    ConferenceVenuesController, ConferenceHallsController
    ConferenceBaseController ← الأب لكل صفحات مشرف القاعات
    HallController       ← فورم "أضف قاعتك" (بدون تسجيل دخول)
    DocumentsController  ← بيبعث الملفات المرفوعة بعد ما يتأكد مين اللي طالبها
    RequestsController   ← أزرار طلب الدم (إرسال، قبول، رفض، إكمال) وبعدها بترجع للصفحة
    BaseController       ← الأب لكل controllers (db + CurrentUser + ShowMessage + GoBack)
    ChatController, NotificationsController,                 ← بترجّع بيانات JSON
    HospitalNotificationsController, PaymentsController,       للجافاسكربت
    ConferenceNotificationsController, AdsController,
    ReportsController, ChatbotController
  Data/              BloodLinkDbContext + Migrations + بيانات تجريبية
  Helpers/           Format, DonationRules, HospitalExchange, BookingList, AdRules, EmailSender, UploadStorage
  wwwroot/           css + js + images
  Program.cs
Database/BloodLink.sql   سكربت SQL كامل لإنشاء الداتابيس (اختياري)
```

كل الـ controllers هي **MVC Controller عادي** (`: Controller`) — ما في `[ApiController]` ولا `ControllerBase`.
controllers الصفحات بترجّع `View()`، و controllers البيانات بترجّع `Json(...)`.

## كيف بيشتغل تسجيل الدخول (الطريقة التقليدية)

1. المستخدم بيعبي الفورم في `Views/Account/Login.cshtml` وبيضغط Sign in.
2. المتصفح بيبعث الفورم لـ `POST /Account/Login`، والـ MVC بيعبي `LoginViewModel` وبيفحص الشروط (`ModelState`).
3. في غلط؟ `return View(form)` ← نفس الصفحة مع الأخطاء.
4. كله صح؟ `SignIn(...)` بيعمل **Cookie** مشفّر فيه رقم المستخدم واسمه ودوره، وبعدها `RedirectToAction`.
5. المتصفح بيبعث الـ Cookie لحاله مع كل طلب، فـ `[Authorize]` و `[Authorize(Roles = "Admin")]` بيشتغلوا.
6. الإعدادات في `Program.cs` (`AddCookie`): صفحة الدخول، ومدة الـ Cookie (7 أيام).

## الدفع (Payment)

مش موجود لسا. الإعلانات (Ads) بتنحفظ بـ `AwaitingPayment = true` (مخفية لحد ما تندفع)،
وحجز القاعات بيضل `Approved` لحد الدفع. الصفحات بتنادي على:
- `POST /api/payments/ad/{id}` → لما ينجح الدفع: `ad.AwaitingPayment = false`
- `POST /api/payments/hall-booking/{id}` → لما ينجح الدفع: `booking.Status = HallBookingStatus.Paid`
- `GET /api/payments/config`

## إعدادات اختيارية (appsettings.json)

- `Google:ClientId` — زر "Continue with Google". فاضي = الزر مخفي.
- `Email` — عشان المستشفى يبعت إيميلات للمتبرعين (Gmail: استخدم App Password).
- `Ollama` — للمساعد (Chatbot). إذا Ollama مش شغّال، المساعد بيقول إنه offline وباقي الموقع بيشتغل عادي.
