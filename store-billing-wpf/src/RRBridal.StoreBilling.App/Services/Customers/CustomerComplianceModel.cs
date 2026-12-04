using System;
using System.Linq;
using CommunityToolkit.Mvvm.ComponentModel;

namespace RRBridal.StoreBilling.App.Services.Customers;

/// <summary>
/// GST type, "GST validated" flag and optional KYC for the customer forms. The GSTIN text itself
/// stays on each form; the form tells this model when the GSTIN is edited or validated.
/// </summary>
public sealed partial class CustomerComplianceModel : ObservableObject
{
    private string _validatedGstin = "";

    [ObservableProperty] private string _customerType = CustomerKyc.Unregistered;
    [ObservableProperty] private bool _gstinValidated;
    [ObservableProperty] private string _kycType = "";
    [ObservableProperty] private string _kycNumber = "";

    public bool IsRegistered
    {
        get => CustomerType == CustomerKyc.Registered;
        set
        {
            if (value)
                CustomerType = CustomerKyc.Registered;
        }
    }

    public bool IsUnregistered
    {
        get => CustomerType == CustomerKyc.Unregistered;
        set
        {
            if (value)
                CustomerType = CustomerKyc.Unregistered;
        }
    }

    public bool IsKycAadhaar
    {
        get => KycType == CustomerKyc.Aadhaar;
        set
        {
            if (value)
                KycType = CustomerKyc.Aadhaar;
        }
    }

    public bool IsKycPan
    {
        get => KycType == CustomerKyc.Pan;
        set
        {
            if (value)
                KycType = CustomerKyc.Pan;
        }
    }

    public string ValidationBadge => GstinValidated ? "GST validated" : "GST not validated";

    partial void OnCustomerTypeChanged(string value)
    {
        OnPropertyChanged(nameof(IsRegistered));
        OnPropertyChanged(nameof(IsUnregistered));
        if (value == CustomerKyc.Unregistered)
        {
            GstinValidated = false;
            _validatedGstin = "";
        }
    }

    partial void OnGstinValidatedChanged(bool value) => OnPropertyChanged(nameof(ValidationBadge));

    private bool _trimmingKyc;

    partial void OnKycTypeChanged(string value)
    {
        OnPropertyChanged(nameof(IsKycAadhaar));
        OnPropertyChanged(nameof(IsKycPan));
        OnPropertyChanged(nameof(KycHint));
        OnPropertyChanged(nameof(KycMaxLength));
        // Switching Aadhaar ↔ PAN clears a value that is never valid for both formats.
        if (!CustomerKyc.IsMasked(KycNumber) && !string.IsNullOrEmpty(KycNumber))
            SetKycNumberSafe("");
        else
            TrimKycNumberToType();
    }

    partial void OnKycNumberChanged(string value) => TrimKycNumberToType();

    /// <summary>12 for Aadhaar, 10 for PAN — bind to the KYC text box MaxLength.</summary>
    public int KycMaxLength => CustomerKyc.MaxInputLength(KycType);

    private void SetKycNumberSafe(string value)
    {
        if (KycNumber == value)
            return;
        _trimmingKyc = true;
        try
        {
            KycNumber = value;
        }
        finally
        {
            _trimmingKyc = false;
        }
    }

    private void TrimKycNumberToType()
    {
        if (_trimmingKyc || string.IsNullOrEmpty(KycNumber) || CustomerKyc.IsMasked(KycNumber))
            return;

        string trimmed;
        if (IsKycAadhaar)
        {
            var digits = CustomerKyc.NormalizeNumber(KycNumber);
            trimmed = new string(digits.Where(char.IsAsciiDigit).Take(CustomerKyc.AadhaarLength).ToArray());
        }
        else if (IsKycPan)
        {
            var normalized = CustomerKyc.NormalizeNumber(KycNumber);
            if (normalized.Length > CustomerKyc.PanLength)
                normalized = normalized[..CustomerKyc.PanLength];
            while (normalized.Length > 0 && !CustomerKyc.IsAcceptablePanPartial(normalized))
                normalized = normalized[..^1];
            trimmed = normalized;
        }
        else
            return;

        if (trimmed != KycNumber)
            SetKycNumberSafe(trimmed);
    }

    /// <summary>The lookup confirmed this GSTIN.</summary>
    public void MarkValidated(string? gstin)
    {
        _validatedGstin = GstinLookupMapper.Normalize(gstin);
        GstinValidated = _validatedGstin.Length > 0;
    }

    /// <summary>Any edit that changes the GSTIN invalidates an earlier successful lookup.</summary>
    public void OnGstinEdited(string? gstin)
    {
        if (GstinValidated
            && !string.Equals(_validatedGstin, GstinLookupMapper.Normalize(gstin), StringComparison.Ordinal))
            GstinValidated = false;
    }

    public void Load(string? customerType, string? gstin, bool gstinValidated, string? kycType, string? kycNumber)
    {
        CustomerType = CustomerKyc.ResolveCustomerType(customerType, gstin);
        if (gstinValidated && IsRegistered)
            MarkValidated(gstin);
        else
        {
            _validatedGstin = "";
            GstinValidated = false;
        }

        KycType = CustomerKyc.ResolveKycType(kycType, kycNumber);
        KycNumber = kycNumber ?? "";
    }

    public void Reset() => Load(CustomerKyc.Unregistered, "", false, "", "");

    /// <summary>
    /// Blocking checks only: a registered customer needs a well-formed GSTIN, and a KYC number that
    /// is typed must be valid. The validated flag itself is never required.
    /// </summary>
    public string? Validate(string? gstin)
    {
        if (IsRegistered)
        {
            if (string.IsNullOrWhiteSpace(gstin))
                return "Enter the GSTIN for a GST registered customer, or choose Unregistered.";
            if (!GstinLookupMapper.IsValidGstin(gstin))
                return "Enter a valid 15-character GSTIN.";
            return null;
        }

        return CustomerKyc.Validate(KycType, KycNumber);
    }

    /// <summary>Placeholder caption under the KYC number box.</summary>
    public string KycHint => IsKycPan
        ? "PAN, e.g. ABCDE1234F"
        : IsKycAadhaar
            ? "Aadhaar, 12 digits"
            : "Aadhaar (12 digits) or PAN (e.g. ABCDE1234F)";
}
