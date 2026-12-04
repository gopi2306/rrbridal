using System.Collections.Generic;
using System.Linq;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>
/// Text lines for the Consignee (Ship to) / Buyer (Bill to) blocks on A4 invoices.
/// Consignee mirrors the buyer.
/// </summary>
public sealed class InvoicePartyLines
{
    public string Name { get; init; } = "";

    public IReadOnlyList<string> AddressLines { get; init; } = new List<string>();

    public string Phone { get; init; } = "";

    /// <summary>Always present so the label prints even when the buyer is unregistered.</summary>
    public string GstinLine { get; init; } = "GSTIN/UIN :";

    /// <summary>Empty when neither a state name nor a GSTIN state code is known.</summary>
    public string StateLine { get; init; } = "";

    public static InvoicePartyLines From(ThermalInvoiceInput input) =>
        From(input.CustomerName, input.CustomerAddress, input.CustomerPhone, input.CustomerGstin, input.CustomerState);

    public static InvoicePartyLines From(string? name, string? addressText, string? phoneText, string? gstinText, string? state)
    {
        var gstin = (gstinText ?? "").Trim();
        var phone = (phoneText ?? "").Trim();

        var address = (addressText ?? "")
            .Split('\n', '\r')
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .ToList();

        return new InvoicePartyLines
        {
            Name = (name ?? "").Trim(),
            AddressLines = address,
            Phone = phone.Length > 0 ? $"Phone: {phone}" : "",
            GstinLine = gstin.Length > 0 ? $"GSTIN/UIN : {gstin}" : "GSTIN/UIN :",
            StateLine = GstStateCodeResolver.FormatStateLine(state, gstin),
        };
    }
}
