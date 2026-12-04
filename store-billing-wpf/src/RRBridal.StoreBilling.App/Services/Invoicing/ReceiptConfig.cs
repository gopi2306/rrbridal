using System;
using System.Collections.Generic;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

public enum InvoicePrintFormat
{
    Thermal,
    A4,
    A5,
    A4Commercial,
    A4TaxInvoice,
}

/// <summary>Print format for credit bill invoices and balance-collection receipts only.</summary>
public enum CreditPrintFormat
{
    Thermal,
    A4,
}

/// <summary>Print format for credit notes (sales return / credit note receipts and their duplicates).</summary>
public enum CreditNotePrintFormat
{
    Thermal,
    A4,
}

public sealed class ReceiptConfigDocument
{
    public StoreProfile Store { get; set; } = new();

    public ReceiptPrintSettings Print { get; set; } = new();

    public DateTime? LastReceiptSettingsSyncUtc { get; set; }
}

public sealed class ReceiptQrSlotConfig
{
    public string Label { get; set; } = "";

    public string Payload { get; set; } = "";
}

public sealed class StoreProfile
{
    public string StoreName { get; set; } = "RR Bridal";

    public string Address { get; set; } = "";

    public string CustomerCarePhone { get; set; } = "";

    /// <summary>Second store mobile printed on invoices (Mobile No. 2).</summary>
    public string CustomerCarePhone2 { get; set; } = "";

    public string Gstin { get; set; } = "";

    public string StateName { get; set; } = "";

    public string FssaiNo { get; set; } = "";

    public string BranchCode { get; set; } = "";

    public string Website { get; set; } = "";

    /// <summary>Printed on A4 Tax Invoice bank details box only.</summary>
    public string BankAccountHolderName { get; set; } = "";

    /// <summary>Printed on A4 Tax Invoice bank details box only.</summary>
    public string BankAccountNumber { get; set; } = "";

    /// <summary>Printed on A4 Tax Invoice bank details box only.</summary>
    public string BankIfsc { get; set; } = "";

    /// <summary>Printed on A4 Tax Invoice bank details box only.</summary>
    public string BankBranchName { get; set; } = "";

    public string TermsAndConditions { get; set; } =
        "Goods once sold are subject to store policy. Please verify bill before leaving.";

    public List<string> PolicyLines { get; set; } = new()
    {
        "Please retain this invoice for exchange reference.",
        "Thank you for shopping with us.",
    };

    public string ThankYouLine { get; set; } = "Thank you for shopping — visit again!";

    public string? LogoUrl { get; set; }

    public string? LogoFilePath { get; set; }

    public List<ReceiptQrSlotConfig> QrSlots { get; set; } = new();

    public bool ShowBillBarcode { get; set; } = true;
}

public sealed class ReceiptPrintSettings
{
    /// <summary>Legacy single printer; migrated to thermal/office fields when those are empty.</summary>
    public string? BillPrinterFullName { get; set; }

    /// <summary>80mm thermal receipt printer queue.</summary>
    public string? ThermalPrinterFullName { get; set; }

    /// <summary>A4 / A5 office invoice printer queue.</summary>
    public string? OfficeInvoicePrinterFullName { get; set; }

    public bool AlwaysUsePrintDialog { get; set; }

    /// <summary>Monospace receipt width in characters (80mm thermal ~42–48).</summary>
    public int ReceiptCharWidth { get; set; } = 48;

    public InvoicePrintFormat PrintFormat { get; set; } = InvoicePrintFormat.Thermal;

    /// <summary>A4 or thermal for Bill on credit and Credit Bills balance receipts.</summary>
    public CreditPrintFormat CreditPrintFormat { get; set; } = CreditPrintFormat.Thermal;

    /// <summary>Thermal (80mm) or A4 template for credit notes / sales return receipts.</summary>
    public CreditNotePrintFormat CreditNotePrintFormat { get; set; } = CreditNotePrintFormat.Thermal;

    public string? CentralPrinterHint { get; set; }

    public string? CentralPrinterModel { get; set; }

    /// <summary>When A4 format: print data values only on Bilal Textiles pre-printed stationery.</summary>
    public bool A4PrePrintedEnabled { get; set; }

    /// <summary>When A5 format: print data values only on pre-printed stationery.</summary>
    public bool A5PrePrintedEnabled { get; set; }

    /// <summary>When PrintFormat is A4, A4Commercial, A4TaxInvoice, or A5: also print 80mm thermal receipt before the invoice.</summary>
    public bool AlsoPrintThermalFirst { get; set; }

    /// <summary>mm alignment and font for A4 Bilal pre-printed value-only mode.</summary>
    public A4PrePrintedLayoutSettings A4PrePrintedLayout { get; set; } = A4PrePrintedLayoutSettings.CreateDefault();

    /// <summary>mm alignment and font for A5 pre-printed value-only mode.</summary>
    public A5PrePrintedLayoutSettings A5PrePrintedLayout { get; set; } = A5PrePrintedLayoutSettings.CreateDefault();
}
