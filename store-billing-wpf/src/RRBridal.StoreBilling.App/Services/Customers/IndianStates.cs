using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using RRBridal.StoreBilling.App.Services.Invoicing;

namespace RRBridal.StoreBilling.App.Services.Customers;

/// <summary>
/// Indian states / UTs for the customer State dropdown and the intra-state (CGST+SGST) versus
/// inter-state (IGST) decision. Names are compared after normalisation so "Jammu &amp; Kashmir",
/// "jammu and kashmir" and "Orissa"/"Odisha" all match.
/// </summary>
public static class IndianStates
{
    public static readonly IReadOnlyList<string> Names = new[]
    {
        "Andaman & Nicobar Islands",
        "Andhra Pradesh",
        "Arunachal Pradesh",
        "Assam",
        "Bihar",
        "Chandigarh",
        "Chhattisgarh",
        "Dadra & Nagar Haveli and Daman & Diu",
        "Delhi",
        "Goa",
        "Gujarat",
        "Haryana",
        "Himachal Pradesh",
        "Jammu & Kashmir",
        "Jharkhand",
        "Karnataka",
        "Kerala",
        "Ladakh",
        "Lakshadweep",
        "Madhya Pradesh",
        "Maharashtra",
        "Manipur",
        "Meghalaya",
        "Mizoram",
        "Nagaland",
        "Odisha",
        "Puducherry",
        "Punjab",
        "Rajasthan",
        "Sikkim",
        "Tamil Nadu",
        "Telangana",
        "Tripura",
        "Uttar Pradesh",
        "Uttarakhand",
        "West Bengal",
    };

    private static readonly Dictionary<string, string> Aliases = new(StringComparer.Ordinal)
    {
        ["orissa"] = "Odisha",
        ["pondicherry"] = "Puducherry",
        ["uttaranchal"] = "Uttarakhand",
        ["nctofdelhi"] = "Delhi",
        ["newdelhi"] = "Delhi",
        ["damananddiu"] = "Dadra & Nagar Haveli and Daman & Diu",
        ["dadraandnagarhaveli"] = "Dadra & Nagar Haveli and Daman & Diu",
        ["dadranagarhavelianddamandiu"] = "Dadra & Nagar Haveli and Daman & Diu",
        ["andamanandnicobar"] = "Andaman & Nicobar Islands",
    };

    private static readonly Dictionary<string, string> ByKey =
        Names.ToDictionary(Key, n => n, StringComparer.Ordinal);

    /// <summary>Lower-case letters only, "&amp;" read as "and".</summary>
    private static string Key(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return "";

        var sb = new StringBuilder(name.Length + 4);
        foreach (var c in name.Trim())
        {
            if (c == '&')
                sb.Append("and");
            else if (char.IsLetter(c))
                sb.Append(char.ToLowerInvariant(c));
        }

        return sb.ToString();
    }

    /// <summary>Canonical dropdown name for a known state; otherwise the trimmed input.</summary>
    public static string Canonical(string? name)
    {
        var trimmed = (name ?? "").Trim();
        var key = Key(trimmed);
        if (key.Length == 0)
            return "";

        if (ByKey.TryGetValue(key, out var canonical))
            return canonical;
        if (Aliases.TryGetValue(key, out var alias))
            return alias;
        return trimmed;
    }

    /// <summary>State name for a two-digit GST state code (or from a full GSTIN); empty when unknown.</summary>
    public static string FromGstCode(string? codeOrGstin)
    {
        var raw = (codeOrGstin ?? "").Trim();
        if (raw.Length == 0)
            return "";

        var code = raw.Length == 2 ? raw : GstStateCodeResolver.ExtractStateCode(raw);
        return Canonical(GstStateCodeResolver.ResolveStateName(code));
    }

    /// <summary>
    /// Store default state: the Settings value, else the company profile state, else the state of the
    /// store GSTIN.
    /// </summary>
    public static string ResolveDefault(string? settingsState, string? profileState, string? storeGstin)
    {
        var fromSettings = Canonical(settingsState);
        if (fromSettings.Length > 0)
            return fromSettings;

        var fromProfile = Canonical(profileState);
        if (fromProfile.Length > 0)
            return fromProfile;

        return FromGstCode(storeGstin);
    }

    /// <summary>
    /// True when the sale crosses states (IGST). A blank state on either side is treated as the
    /// default state, i.e. CGST + SGST.
    /// </summary>
    public static bool IsInterState(string? defaultState, string? customerState)
    {
        var home = Key(Canonical(defaultState));
        var customer = Key(Canonical(customerState));
        if (home.Length == 0 || customer.Length == 0)
            return false;

        return !string.Equals(home, customer, StringComparison.Ordinal);
    }
}
