using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BloodLink.Data.Migrations
{
    /// <inheritdoc />
    public partial class HallPayoutSplit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BankAccountHolder",
                table: "VenueRequests",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "BankName",
                table: "VenueRequests",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Iban",
                table: "VenueRequests",
                type: "nvarchar(34)",
                maxLength: 34,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SwiftCode",
                table: "VenueRequests",
                type: "nvarchar(11)",
                maxLength: 11,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BankAccountHolder",
                table: "Halls",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BankName",
                table: "Halls",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Iban",
                table: "Halls",
                type: "nvarchar(34)",
                maxLength: 34,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StripeAccountId",
                table: "Halls",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SwiftCode",
                table: "Halls",
                type: "nvarchar(11)",
                maxLength: 11,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "HallShare",
                table: "HallBookings",
                type: "decimal(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "PlatformFee",
                table: "HallBookings",
                type: "decimal(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "StripeTransferId",
                table: "HallBookings",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 1,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 2,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 3,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 4,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 5,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });

            migrationBuilder.UpdateData(
                table: "Halls",
                keyColumn: "Id",
                keyValue: 6,
                columns: new[] { "BankAccountHolder", "BankName", "Iban", "StripeAccountId", "SwiftCode" },
                values: new object[] { null, null, null, null, null });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BankAccountHolder",
                table: "VenueRequests");

            migrationBuilder.DropColumn(
                name: "BankName",
                table: "VenueRequests");

            migrationBuilder.DropColumn(
                name: "Iban",
                table: "VenueRequests");

            migrationBuilder.DropColumn(
                name: "SwiftCode",
                table: "VenueRequests");

            migrationBuilder.DropColumn(
                name: "BankAccountHolder",
                table: "Halls");

            migrationBuilder.DropColumn(
                name: "BankName",
                table: "Halls");

            migrationBuilder.DropColumn(
                name: "Iban",
                table: "Halls");

            migrationBuilder.DropColumn(
                name: "StripeAccountId",
                table: "Halls");

            migrationBuilder.DropColumn(
                name: "SwiftCode",
                table: "Halls");

            migrationBuilder.DropColumn(
                name: "HallShare",
                table: "HallBookings");

            migrationBuilder.DropColumn(
                name: "PlatformFee",
                table: "HallBookings");

            migrationBuilder.DropColumn(
                name: "StripeTransferId",
                table: "HallBookings");
        }
    }
}
