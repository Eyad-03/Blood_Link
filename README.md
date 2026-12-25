# 🩸 BloodLink

**BloodLink connects blood donors, patients and hospitals in Jordan.**
A patient finds a compatible donor nearby, the donor accepts, and the hospital confirms the donation.

Graduation project, Orange Coding Academy (Irbid, Cohort 6), by **Eyad Mansur**.

![BloodLink home page](docs/images/home.jpg)

## 📄 Project files

| File | What is inside | Download |
|------|----------------|----------|
| **Documentation** (Word) | Requirements, system design, database diagrams, test cases and known issues | [BloodLink_Documentation.docx](docs/BloodLink_Documentation.docx?raw=true) |
| **Presentation** (PowerPoint) | 17 slides that explain the idea and how the website works | [BloodLink_Presentation.pptx](docs/BloodLink_Presentation.pptx?raw=true) |
| **Developer guide** (Arabic) | Demo accounts, project folders, sign-in and payment | [BloodLink-FrontendDb/README.md](BloodLink-FrontendDb/README.md) |

## 💡 The idea

When a patient needs blood, the family usually searches with calls and social media posts.
They don't know who is compatible, who is close, or who can donate now.
BloodLink puts the patient, the donor and the hospital in one place:

1. **Search:** the patient chooses a blood type and sees compatible donors, the nearest first.
2. **Request:** the patient picks a donor and a hospital, and sends a request.
3. **Accept:** the donor accepts, and a chat opens between them.
4. **Visit:** the donor goes to the hospital and appears in its walk-in list.
5. **Confirm:** the hospital confirms the donation, and a verified record is saved.

## 👥 Who uses it

| User | What they can do |
|------|------------------|
| **Donor** | Answer requests, book a donation visit, turn availability on or off |
| **Recipient** | Search for donors, send requests, follow their progress and chat |
| **Hospital** | Manage blood stock, appointments, walk-in donors, donation records and campaigns |
| **Doctor** | Draw the blood from the donors the hospital assigns, and write the result |
| **Conference supervisor** | Manage halls, venue requests and hall bookings |
| **Admin** | Verify hospitals, manage users and read reports |

## ✨ Main features

- **Blood type matching:** the search shows only donors the patient can receive from.
- **Donor safety:** a donor is unavailable for 3 months after a donation, then available again automatically.
- **Blood stock:** the hospital chooses the units taken (1 or 2) before completing an appointment, and the stock is updated.
- **Help between hospitals:** a hospital that is short of blood can ask the others. The helper always keeps at least 15 units.
- **Campaigns:** hospitals can book a hall and publish health events, and pay by card with Stripe.
- **Data assistant:** a chatbot that answers questions about the website's data, using a local AI model (Ollama).
- **Arabic and English:** the whole page changes direction with the language, on computers and phones.

## 🖼️ Screenshots

All names and numbers in the pictures are demo data.

| My requests (recipient) | Book a donation (donor) |
|---|---|
| ![My requests page](docs/images/recipient-requests.jpg) | ![Booking page](docs/images/book-donation.jpg) |

| Hospital dashboard | Hospital dashboard in Arabic |
|---|---|
| ![Hospital dashboard](docs/images/hospital-dashboard.jpg) | ![Hospital dashboard in Arabic](docs/images/hospital-arabic.jpg) |

| Blood requests between hospitals |
|---|
| ![Blood requests between hospitals](docs/images/blood-requests.jpg) |

## 🛠️ Built with

- **ASP.NET Core MVC** on .NET 10 (C#), with Razor views
- **Entity Framework Core** and **SQL Server**
- **HTML, CSS and JavaScript**
- Cookie sign-in with roles, and Google sign-in
- Stripe (test mode), OpenStreetMap with Leaflet, SMTP email and Ollama

## 🚀 How to run it

You need **Visual Studio 2026** with .NET 10, and **SQL Server Express**.

1. Download the code:

   ```bash
   git clone -b mvc https://github.com/Eyad-03/Blood_Link.git
   ```

2. Open `BloodLink-FrontendDb/BloodLink.sln` in Visual Studio.
3. If your SQL Server has another name, change `DefaultConnection` in `BloodLink-FrontendDb/BloodLink/appsettings.json`.
4. Press **F5**.

The first run creates the database and adds the demo accounts.
Their emails and passwords are in the [developer guide](BloodLink-FrontendDb/README.md).

### Optional settings

The website works without these. Each one only turns on its own feature.

| Setting | Feature |
|---------|---------|
| `Google:ClientId` | "Continue with Google" button |
| `Stripe:SecretKey` | Card payments |
| `Email:UserName`, `Email:Password`, `Email:FromAddress` | Emails from the hospital to donors |
| `Assistant:Url`, `Assistant:Model` | Data assistant (Ollama must be running) |

Keep secret keys and passwords in **User Secrets**, never in `appsettings.json`.

## 📁 Project structure

```
Blood_Link/
├── README.md
├── docs/                      Documentation, presentation and pictures
└── BloodLink-FrontendDb/
    ├── BloodLink.sln
    ├── README.md              Developer guide (Arabic)
    ├── Database/              SQL script (optional)
    └── BloodLink/
        ├── Controllers/       Receive the requests and return the pages
        ├── Models/            Database tables and page models
        ├── Views/             Pages (.cshtml)
        ├── Data/              DbContext, migrations and demo data
        ├── Helpers/           Shared rules (donation, blood types, payment...)
        └── wwwroot/           CSS, JavaScript, fonts and images
```

## 🔜 What comes next

- Password reset by email (the link is there, but the feature is not built yet)
- Reminders for late donors
- A blood map of Jordan that shows where each type is needed
