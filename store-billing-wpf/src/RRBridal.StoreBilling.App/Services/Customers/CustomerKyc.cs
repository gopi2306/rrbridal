using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace RRBridal.StoreBilling.App.Services.Customers;

/// <summary>Customer GST type and optional KYC (Aadhaar / PAN) rules, mirroring the Central API.</summary>
public static class CustomerKyc
{
    public const string Registered = "registered";
    public const string Unregistered = "unregistered";
    public const string Aadhaar = "aadhaar";
    public const string Pan = "pan";

    public const int AadhaarLength = 12;
    public const int PanLength = 10;

    private static readonly Regex PanPattern = new(
        "^[A-Z]{5}[0-9]{4}[A-Z]$",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    /// <summary>Explicit type when valid; otherwise derived from the GSTIN.</summary>
    public static string ResolveCustomerType(string? customerType, string? gstin)
    {
        var t = (customerType ?? "").Trim().ToLowerInvariant();
        if (t is Registered or Unregistered)
            return t;
        return string.IsNullOrWhiteSpace(gstin) ? Unregistered : Registered;
    }

    /// <summary>Strips spaces and hyphens and upper-cases (Aadhaar often typed as 1234 5678 9012).</summary>
    public static string NormalizeNumber(string? number) =>
        new string((number ?? "").Where(c => !char.IsWhiteSpace(c) && c != '-').ToArray()).ToUpperInvariant();

    public static bool IsAadhaar(string? number)
    {
        var n = NormalizeNumber(number);
        return n.Length == AadhaarLength && n.All(char.IsAsciiDigit);
    }

    public static bool IsPan(string? number) => PanPattern.IsMatch(NormalizeNumber(number));

    /// <summary>Numbers returned by Central list calls are masked (********1234) and must not be re-saved.</summary>
    public static bool IsMasked(string? number) => (number ?? "").Contains('*');

    /// <summary>Selected type when valid; otherwise inferred from the number; empty when no number.</summary>
    public static string ResolveKycType(string? kycType, string? number)
    {
        var n = NormalizeNumber(number);
        if (n.Length == 0)
            return "";

        var t = (kycType ?? "").Trim().ToLowerInvariant();
        if (t is Aadhaar or Pan)
            return t;
        return IsAadhaar(n) ? Aadhaar : IsPan(n) ? Pan : "";
    }

    /// <summary>KYC is optional: blank is fine, but a number that is entered must match its type.</summary>
    public static string? Validate(string? kycType, string? number)
    {
        if (IsMasked(number))
            return null;

        var n = NormalizeNumber(number);
        if (n.Length == 0)
            return null;

        var type = ResolveKycType(kycType, n);
        return type switch
        {
            Aadhaar => IsAadhaar(n) ? null : "Aadhaar number must be 12 digits.",
            Pan => IsPan(n) ? null : "PAN must look like ABCDE1234F.",
            _ => "Enter a valid 12-digit Aadhaar or 10-character PAN.",
        };
    }

    /// <summary>Max typed length for the current KYC type (Aadhaar 12, PAN 10).</summary>
    public static int MaxInputLength(string? kycType) =>
        string.Equals((kycType ?? "").Trim(), Pan, StringComparison.OrdinalIgnoreCase)
            ? PanLength
            : AadhaarLength;

    /// <summary>
    /// Keeps only characters valid while typing for the selected KYC type.
    /// Aadhaar: digits only, at most 12. PAN: progressive ABCDE1234F shape, at most 10.
    /// </summary>
    public static bool IsAcceptableInput(string text, string? kycType = null)
    {
        if (string.IsNullOrEmpty(text))
            return true;
        if (IsMasked(text))
            return text.Length <= Math.Max(AadhaarLength, PanLength);

        var type = (kycType ?? "").Trim().ToLowerInvariant();
        if (type == Pan)
            return IsAcceptablePanPartial(text);
        if (type == Aadhaar)
            return IsAcceptableAadhaarPartial(text);

        // No type chosen yet: allow either path, but still cap length/shape.
        if (text.All(char.IsAsciiDigit))
            return IsAcceptableAadhaarPartial(text);
        return IsAcceptablePanPartial(text);
    }

    /// <summary>Digits only, at most 12 (spaces/hyphens allowed while typing).</summary>
    public static bool IsAcceptableAadhaarPartial(string text)
    {
        if (text.Length == 0)
            return true;
        if (!text.All(c => char.IsAsciiDigit(c) || c is ' ' or '-'))
            return false;
        return text.Count(char.IsAsciiDigit) <= AadhaarLength;
    }

    /// <summary>Progressive PAN: positions 1-5 letters, 6-9 digits, 10 letter.</summary>
    public static bool IsAcceptablePanPartial(string text)
    {
        var n = NormalizeNumber(text);
        if (n.Length > PanLength)
            return false;
        if (text.Any(c => !(char.IsAsciiLetterOrDigit(c) || c is ' ' or '-')))
            return false;

        for (var i = 0; i < n.Length; i++)
        {
            var c = n[i];
            var ok = i switch
            {
                < 5 => char.IsAsciiLetter(c),
                < 9 => char.IsAsciiDigit(c),
                _ => char.IsAsciiLetter(c),
            };
            if (!ok)
                return false;
        }

        return true;
    }
}
