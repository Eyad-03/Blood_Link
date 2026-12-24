using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BloodLink.Data.Migrations
{
    /// <inheritdoc />
    public partial class HospitalBloodRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "HospitalRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OrganizationId = table.Column<int>(type: "int", nullable: false),
                    BloodType = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    Units = table.Column<int>(type: "int", nullable: false),
                    Priority = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    NeedBy = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HospitalRequests", x => x.Id);
                    table.CheckConstraint("CK_HospitalRequests_Units", "[Units] > 0");
                    table.ForeignKey(
                        name: "FK_HospitalRequests_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "HospitalHelps",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    HospitalRequestId = table.Column<int>(type: "int", nullable: false),
                    OrganizationId = table.Column<int>(type: "int", nullable: false),
                    Units = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    AcceptedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    SentAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ReceivedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HospitalHelps", x => x.Id);
                    table.CheckConstraint("CK_HospitalHelps_Units", "[Units] > 0");
                    table.ForeignKey(
                        name: "FK_HospitalHelps_HospitalRequests_HospitalRequestId",
                        column: x => x.HospitalRequestId,
                        principalTable: "HospitalRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_HospitalHelps_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "HospitalHelpMessages",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    HospitalHelpId = table.Column<int>(type: "int", nullable: false),
                    OrganizationId = table.Column<int>(type: "int", nullable: false),
                    Text = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    SentAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ReadAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HospitalHelpMessages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_HospitalHelpMessages_HospitalHelps_HospitalHelpId",
                        column: x => x.HospitalHelpId,
                        principalTable: "HospitalHelps",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_HospitalHelpMessages_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_HospitalHelpMessages_HospitalHelpId",
                table: "HospitalHelpMessages",
                column: "HospitalHelpId");

            migrationBuilder.CreateIndex(
                name: "IX_HospitalHelpMessages_OrganizationId",
                table: "HospitalHelpMessages",
                column: "OrganizationId");

            migrationBuilder.CreateIndex(
                name: "IX_HospitalHelps_HospitalRequestId",
                table: "HospitalHelps",
                column: "HospitalRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_HospitalHelps_OrganizationId",
                table: "HospitalHelps",
                column: "OrganizationId");

            migrationBuilder.CreateIndex(
                name: "IX_HospitalRequests_OrganizationId",
                table: "HospitalRequests",
                column: "OrganizationId");

            migrationBuilder.CreateIndex(
                name: "IX_HospitalRequests_Status_NeedBy",
                table: "HospitalRequests",
                columns: new[] { "Status", "NeedBy" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HospitalHelpMessages");

            migrationBuilder.DropTable(
                name: "HospitalHelps");

            migrationBuilder.DropTable(
                name: "HospitalRequests");
        }
    }
}
