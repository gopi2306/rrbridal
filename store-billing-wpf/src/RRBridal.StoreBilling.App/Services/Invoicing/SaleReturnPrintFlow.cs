using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using RRBridal.StoreBilling.App.Services.Ui;
using MongoDB.Bson;
using RRBridal.StoreBilling.App.Models;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>Thermal sales return / credit note preview and print.</summary>
public static class SaleReturnPrintFlow
{
    public static async Task<bool> ShowAsync(
        AppServices services,
        IReadOnlyList<SaleReturnLineItem> returnLines,
        string returnNo,
        string originalBillNo,
        string returnModeLabel,
        decimal grossAmount,
        decimal returnTotal,
        decimal cgstTotal,
        decimal sgstTotal,
        decimal igstTotal,
        bool isInterState,
        string? creditNoteNo = null,
        decimal cashRefunded = 0m,
        bool isDuplicate = false,
        DateTime? returnPostedUtc = null)
    {
        try
        {
            services.CentralAuthSession.ApplyTo(services.CentralApi);
            var (profileOk, profileMsg) = await services.ReceiptConfigSync.EnsureProfileReadyForPrintAsync();
            if (!profileOk)
            {
                AppDialog.Show(profileMsg, "Receipt settings", MessageBoxButton.OK, MessageBoxImage.Warning);
                return false;
            }

            var config = services.ReceiptConfig.Current;
            var printSettings = config.Print;
            var charWidth = printSettings.ReceiptCharWidth is >= 32 and <= 56 ? printSettings.ReceiptCharWidth : 48;
            var localPosted = returnPostedUtc?.ToLocalTime() ?? DateTime.Now;

            var input = new ThermalSaleReturnInput
            {
                Store = config.Store,
                CharWidth = charWidth,
                ReturnNo = returnNo,
                OriginalBillNo = originalBillNo,
                UserName = services.UserSession?.LoggedInUser.Name ?? "",
                Counter = services.StoreContext.PosCounter,
                ReturnDate = localPosted.ToString("dd/MM/yy", CultureInfo.GetCultureInfo("en-IN")),
                ReturnTime = localPosted.ToString("h:mmtt", CultureInfo.GetCultureInfo("en-IN")).ToUpperInvariant(),
                ReturnModeLabel = returnModeLabel,
                CreditNoteNo = creditNoteNo,
                Lines = returnLines.Select(l => new SaleReturnLineSnap
                {
                    Description = string.IsNullOrWhiteSpace(l.Description) ? l.ProductCode : l.Description,
                    Qty = l.ReturnQty,
                    Rate = l.Rate,
                    Amount = l.LineReturnTotal,
                }).ToList(),
                TotalQty = returnLines.Sum(l => l.ReturnQty),
                ItemCount = returnLines.Count,
                GrossAmount = grossAmount,
                TaxTotal = cgstTotal + sgstTotal + igstTotal,
                ReturnAmount = returnTotal,
                IsInterState = isInterState,
                CgstTotal = cgstTotal,
                SgstTotal = sgstTotal,
                IgstTotal = igstTotal,
                CashRefunded = cashRefunded,
                IsDuplicateCopy = isDuplicate,
            };

            return await ShowFromThermalInputAsync(services, input, returnNo, returnModeLabel);
        }
        catch (Exception ex)
        {
            AppDialog.Show($"Could not open return receipt preview: {ex.Message}", "Print", MessageBoxButton.OK, MessageBoxImage.Warning);
            return false;
        }
    }

    public static async Task<bool> ShowLegacyAsync(
        AppServices services,
        IReadOnlyList<LegacyReturnLineItem> returnLines,
        string returnNo,
        string originalBillNo,
        string originalBillDateDisplay,
        string returnModeLabel,
        decimal grossAmount,
        decimal returnTotal,
        decimal cgstTotal,
        decimal sgstTotal,
        decimal igstTotal,
        bool isInterState,
        string? creditNoteNo = null,
        decimal cashRefunded = 0m)
    {
        try
        {
            services.CentralAuthSession.ApplyTo(services.CentralApi);
            var (profileOk, profileMsg) = await services.ReceiptConfigSync.EnsureProfileReadyForPrintAsync();
            if (!profileOk)
            {
                AppDialog.Show(profileMsg, "Receipt settings", MessageBoxButton.OK, MessageBoxImage.Warning);
                return false;
            }

            var config = services.ReceiptConfig.Current;
            var printSettings = config.Print;
            var charWidth = printSettings.ReceiptCharWidth is >= 32 and <= 56 ? printSettings.ReceiptCharWidth : 48;
            var localPosted = DateTime.Now;

            var input = new ThermalSaleReturnInput
            {
                Store = config.Store,
                CharWidth = charWidth,
                ReturnNo = returnNo,
                OriginalBillNo = originalBillNo,
                UserName = services.UserSession?.LoggedInUser.Name ?? "",
                Counter = services.StoreContext.PosCounter,
                ReturnDate = localPosted.ToString("dd/MM/yy", CultureInfo.GetCultureInfo("en-IN")),
                ReturnTime = localPosted.ToString("h:mmtt", CultureInfo.GetCultureInfo("en-IN")).ToUpperInvariant(),
                ReturnModeLabel = returnModeLabel,
                CreditNoteNo = creditNoteNo,
                Lines = returnLines.Select(l => new SaleReturnLineSnap
                {
                    Description = string.IsNullOrWhiteSpace(l.Description) ? l.ProductCode : l.Description,
                    Qty = l.Qty,
                    Rate = l.Rate,
                    Amount = l.LineReturnTotal,
                }).ToList(),
                TotalQty = returnLines.Sum(l => l.Qty),
                ItemCount = returnLines.Count,
                GrossAmount = grossAmount,
                TaxTotal = cgstTotal + sgstTotal + igstTotal,
                ReturnAmount = returnTotal,
                IsInterState = isInterState,
                CgstTotal = cgstTotal,
                SgstTotal = sgstTotal,
                IgstTotal = igstTotal,
                CashRefunded = cashRefunded,
                IsLegacy = true,
                OriginalBillDateDisplay = originalBillDateDisplay,
            };

            return await ShowFromThermalInputAsync(services, input, returnNo, returnModeLabel);
        }
        catch (Exception ex)
        {
            AppDialog.Show($"Could not open return receipt preview: {ex.Message}", "Print", MessageBoxButton.OK, MessageBoxImage.Warning);
            return false;
        }
    }

    public static async Task<bool> ShowFromReturnDocumentAsync(
        AppServices services,
        BsonDocument returnDoc,
        string? creditNoteNo,
        bool isDuplicate = false)
    {
        try
        {
            services.CentralAuthSession.ApplyTo(services.CentralApi);
            var (profileOk, profileMsg) = await services.ReceiptConfigSync.EnsureProfileReadyForPrintAsync();
            if (!profileOk)
            {
                AppDialog.Show(profileMsg, "Receipt settings", MessageBoxButton.OK, MessageBoxImage.Warning);
                return false;
            }

            var config = services.ReceiptConfig.Current;
            var printSettings = config.Print;
            var charWidth = printSettings.ReceiptCharWidth is >= 32 and <= 56 ? printSettings.ReceiptCharWidth : 48;
            var returnNo = returnDoc.GetValue("returnNo", "").AsString;
            var returnMode = returnDoc.GetValue("returnMode", "").AsString;
            var returnModeLabel = string.Equals(returnMode, "credit_note", StringComparison.OrdinalIgnoreCase)
                ? "Credit Note"
                : "Cash";

            DateTime? postedUtc = null;
            if (returnDoc.TryGetValue("createdAtUtc", out var cu) && cu.IsString
                && DateTime.TryParse(cu.AsString, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dt))
                postedUtc = dt.Kind == DateTimeKind.Utc ? dt : dt.ToUniversalTime();

            var input = SaleReturnDocumentMapper.MapFromReturnDocument(
                returnDoc,
                config.Store,
                charWidth,
                services.UserSession?.LoggedInUser.Name ?? "",
                services.StoreContext.PosCounter,
                creditNoteNo,
                isDuplicate,
                postedUtc);

            return await ShowFromThermalInputAsync(services, input, returnNo, returnModeLabel);
        }
        catch (Exception ex)
        {
            AppDialog.Show($"Could not open return receipt preview: {ex.Message}", "Print", MessageBoxButton.OK, MessageBoxImage.Warning);
            return false;
        }
    }

    /// <summary>Sample credit note used by Settings → Preview credit note.</summary>
    public static ThermalSaleReturnInput CreateSampleInput(StoreProfile store, int charWidth) => new()
    {
        Store = store,
        CharWidth = charWidth is >= 32 and <= 56 ? charWidth : 48,
        ReturnNo = "RET-SAMPLE-0001",
        OriginalBillNo = "SAMPLE-0001",
        UserName = "Admin",
        Counter = "1",
        ReturnDate = DateTime.Now.ToString("dd/MM/yy", CultureInfo.GetCultureInfo("en-IN")),
        ReturnTime = DateTime.Now.ToString("h:mmtt", CultureInfo.GetCultureInfo("en-IN")).ToUpperInvariant(),
        ReturnModeLabel = "Credit Note",
        CreditNoteNo = "CN-SAMPLE-0001",
        Lines = new List<SaleReturnLineSnap>
        {
            new() { Description = "Sample party wear suit - M to XXL", Qty = 1, Rate = 1095m, Amount = 1095m },
            new() { Description = "Sample half saree", Qty = 2, Rate = 750m, Amount = 1500m },
        },
        TotalQty = 3,
        ItemCount = 2,
        GrossAmount = 2595m,
        TaxTotal = 0m,
        ReturnAmount = 2595m,
        IsInterState = false,
    };

    /// <summary>Preview a given return with the chosen format (does not change saved settings).</summary>
    public static Task<bool> ShowPreviewAsync(
        AppServices services,
        ThermalSaleReturnInput input,
        CreditNotePrintFormat format) =>
        ShowFromThermalInputAsync(services, input, input.ReturnNo, input.ReturnModeLabel, format);

    private static async Task<bool> ShowFromThermalInputAsync(
        AppServices services,
        ThermalSaleReturnInput input,
        string returnNo,
        string returnModeLabel,
        CreditNotePrintFormat? formatOverride = null)
    {
        var config = services.ReceiptConfig.Current;
        var printSettings = config.Print;
        var charWidth = printSettings.ReceiptCharWidth is >= 32 and <= 56 ? printSettings.ReceiptCharWidth : 48;
        var format = formatOverride ?? printSettings.CreditNotePrintFormat;

        if (format == CreditNotePrintFormat.A4)
        {
            var a4BarcodeNo = !string.IsNullOrWhiteSpace(input.CreditNoteNo) ? input.CreditNoteNo.Trim() : returnNo;
            var a4Assets = await ThermalReceiptDocumentBuilder.BuildAssetsAsync(
                config,
                a4BarcodeNo,
                services.ReceiptLogoCache);
            var a4Doc = SaleReturnA4DocumentBuilder.Create(input, a4Assets.BillBarcode);
            var a4Title = (SaleReturnA4DocumentBuilder.IsCreditNote(input) ? "Credit note" : "Sales return")
                + (input.IsDuplicateCopy ? " duplicate (A4)" : " (A4)");

            var a4Win = new Views.InvoicePrintPreviewWindow(
                services,
                a4Doc,
                invoiceText: a4Title,
                printInvoiceEnabled: true,
                thermalDocument: null,
                dualPrint: false,
                forceThermalPrinter: false,
                printerKindOverride: BillPrinterKind.OfficeInvoice)
            {
                Owner = Application.Current.MainWindow,
                Title = a4Title,
                Width = 720,
                Height = 820,
            };
            a4Win.ShowDialog();
            return a4Win.PrintSucceeded;
        }

        var text = ThermalSaleReturnTextBuilder.Build(input);
        var barcodeNo = !string.IsNullOrWhiteSpace(input.CreditNoteNo)
            ? input.CreditNoteNo.Trim()
            : returnNo;
        var fullAssets = await ThermalReceiptDocumentBuilder.BuildAssetsAsync(
            config,
            barcodeNo,
            services.ReceiptLogoCache);
        var assets = new ThermalReceiptAssets
        {
            BillBarcode = fullAssets.BillBarcode,
            BillNoLabel = fullAssets.BillNoLabel,
        };
        var fontSize = charWidth >= 48 ? 9.0 : 10.0;
        var doc = BillPrintService.CreateReceiptDocument(text, assets, fontSize);

        var dlg = new Views.InvoicePrintPreviewWindow(
            services,
            doc,
            text,
            printInvoiceEnabled: true,
            forceThermalPrinter: true)
        {
            Owner = Application.Current.MainWindow,
            Title = string.Equals(returnModeLabel, "Credit Note", StringComparison.OrdinalIgnoreCase)
                ? input.IsDuplicateCopy ? "Credit note duplicate preview" : "Credit note preview"
                : input.IsDuplicateCopy ? "Sales return duplicate preview" : "Sales return preview",
        };
        dlg.ShowDialog();
        return dlg.PrintSucceeded;
    }
}
