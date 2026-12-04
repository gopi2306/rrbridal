using System.Collections.Generic;
using System.Linq;
using RRBridal.StoreBilling.App.Services.Payments;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>Formats a payment breakdown as "Cash - 1,000.00, UPI - 2,000.00".</summary>
public static class PaymentSplitText
{
    private static readonly System.Globalization.CultureInfo In = System.Globalization.CultureInfo.GetCultureInfo("en-IN");

    public static string Format(IEnumerable<(string Mode, decimal Amount)> legs)
    {
        var parts = legs
            .Where(l => l.Amount > 0 && !string.IsNullOrWhiteSpace(l.Mode))
            .Select(l => $"{l.Mode.Trim()} - {l.Amount.ToString("N2", In)}");
        return string.Join(", ", parts);
    }
}

public sealed class PaymentReceiptSnap
{
    public decimal CashPaid { get; init; }
    public decimal CardPaid { get; init; }
    public decimal UpiPaid { get; init; }
    public decimal CreditNotePaid { get; init; }
    public decimal? CashReceived { get; init; }
    public decimal? BalanceReturn { get; init; }
    public string PaymentModeSummary { get; init; } = "";
    public bool IsPreview { get; init; }

    public static PaymentReceiptSnap Preview() => new() { IsPreview = true, PaymentModeSummary = "Preview" };

    /// <summary>
    /// Chosen payment mode(s) with amounts, e.g. "Cash - 1,000.00, UPI - 2,000.00".
    /// Empty for previews or when nothing was paid.
    /// </summary>
    public string FormatSplitLine()
    {
        if (IsPreview)
            return "";

        return PaymentSplitText.Format(new (string Mode, decimal Amount)[]
        {
            ("Cash", CashPaid),
            ("UPI", UpiPaid),
            ("Card", CardPaid),
            ("Credit Note", CreditNotePaid),
        });
    }

    public static PaymentReceiptSnap FromLegs(
        IReadOnlyList<(PaymentProviderKind Provider, decimal Amount)> legs,
        string modeSummary,
        decimal? cashReceived = null,
        decimal? balanceReturn = null)
    {
        decimal cash = 0, card = 0, upi = 0, cn = 0;
        foreach (var (provider, amount) in legs)
        {
            switch (provider)
            {
                case PaymentProviderKind.Cash:
                    cash += amount;
                    break;
                case PaymentProviderKind.PineLabs:
                    card += amount;
                    break;
                case PaymentProviderKind.Razorpay:
                    upi += amount;
                    break;
                case PaymentProviderKind.CreditNote:
                    cn += amount;
                    break;
            }
        }

        return new PaymentReceiptSnap
        {
            CashPaid = cash,
            CardPaid = card,
            UpiPaid = upi,
            CreditNotePaid = cn,
            CashReceived = cashReceived,
            BalanceReturn = balanceReturn,
            PaymentModeSummary = modeSummary,
        };
    }
}
