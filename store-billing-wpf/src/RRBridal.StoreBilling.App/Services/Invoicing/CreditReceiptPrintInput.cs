using System;
using System.Collections.Generic;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

public enum CreditReceiptKind
{
    CreditInvoiceAtPost,
    BalanceCollection,
}

public sealed class CreditPaymentHistoryRow
{
    public string Kind { get; init; } = "";
    public string ReceivedAtDisplay { get; init; } = "";
    public decimal Amount { get; init; }
    /// <summary>Settlement discount given with this payment (zero when none).</summary>
    public decimal Discount { get; init; }
    public string Mode { get; init; } = "";
    public string Reference { get; init; } = "";
    public string ReceiptNo { get; init; } = "";
    public string ReceivedBy { get; init; } = "";
}

public sealed class CreditReceiptLine
{
    public int LineNo { get; init; }
    public string Description { get; init; } = "";
    public decimal Qty { get; init; }
    public decimal Rate { get; init; }
    public decimal Amount { get; init; }
}

public sealed class CreditReceiptPrintInput
{
    public required CreditReceiptKind Kind { get; init; }

    public required StoreProfile Store { get; init; }

    public int CharWidth { get; init; } = 48;

    public required string BillNo { get; init; }

    public string BillDate { get; init; } = "";

    public string? ReceiptNo { get; init; }

    public string CustomerName { get; init; } = "";

    public string CustomerPhone { get; init; } = "";

    public string CustomerCode { get; init; } = "";

    public string Salesman { get; init; } = "";

    public string Counter { get; init; } = "";

    public IReadOnlyList<CreditReceiptLine> Lines { get; init; } = Array.Empty<CreditReceiptLine>();

    public decimal TotalPayable { get; init; }

    public decimal AdvanceAtPost { get; init; }

    public decimal AmountPaidThisTime { get; init; }

    public decimal CumulativeAmountPaid { get; init; }

    /// <summary>Settlement discount given with this receipt (admin only). Zero when none.</summary>
    public decimal DiscountThisTime { get; init; }

    public decimal BalanceDue { get; init; }

    public string Status { get; init; } = "";

    /// <summary>Buyer address, GSTIN and state printed in the BILL TO block.</summary>
    public string CustomerAddress { get; init; } = "";

    public string CustomerGstin { get; init; } = "";

    public string CustomerState { get; init; } = "";

    /// <summary>Mode and amount of each payment taken with this document (cash / UPI / card / credit note).</summary>
    public IReadOnlyList<(string Mode, decimal Amount)> PaymentLegs { get; init; } = Array.Empty<(string, decimal)>();

    /// <summary>"Cash - 1,000.00, UPI - 2,000.00" or empty when there is no breakdown.</summary>
    public string PaymentLine => PaymentSplitText.Format(PaymentLegs);

    public string PaymentMode { get; init; } = "";

    public string Reference { get; init; } = "";

    public string ReceivedBy { get; init; } = "";

    public string ReceivedAtDisplay { get; init; } = "";

    public IReadOnlyList<CreditPaymentHistoryRow> PaymentHistory { get; init; } = Array.Empty<CreditPaymentHistoryRow>();

    public string DocumentTitle =>
        Kind == CreditReceiptKind.BalanceCollection ? "PAYMENT RECEIPT" : "CREDIT INVOICE";
}
