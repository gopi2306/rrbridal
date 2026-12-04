using RRBridal.StoreBilling.App.Services.Customers;
using Xunit;

namespace RRBridal.StoreBilling.Tests;

public sealed class CustomerKycTests
{
    [Theory]
    [InlineData(null, "", "unregistered")]
    [InlineData("", "06AACCG0527D1Z8", "registered")]
    [InlineData("registered", "", "registered")]
    [InlineData("unregistered", "06AACCG0527D1Z8", "unregistered")]
    public void ResolveCustomerType(string? type, string gstin, string expected) =>
        Assert.Equal(expected, CustomerKyc.ResolveCustomerType(type, gstin));

    [Theory]
    [InlineData("1234 5678 9012", true)]
    [InlineData("123456789012", true)]
    [InlineData("12345", false)]
    [InlineData("ABCDE1234F", false)]
    public void IsAadhaar(string number, bool ok) =>
        Assert.Equal(ok, CustomerKyc.IsAadhaar(number));

    [Theory]
    [InlineData("ABCDE1234F", true)]
    [InlineData("abcde1234f", true)]
    [InlineData("ABCDE1234", false)]
    [InlineData("123456789012", false)]
    public void IsPan(string number, bool ok) =>
        Assert.Equal(ok, CustomerKyc.IsPan(number));

    [Theory]
    [InlineData("", "", null)]
    [InlineData("aadhaar", "123456789012", null)]
    [InlineData("pan", "ABCDE1234F", null)]
    [InlineData("aadhaar", "12345", "Aadhaar number must be 12 digits.")]
    [InlineData("pan", "123456789012", "PAN must look like ABCDE1234F.")]
    [InlineData("", "nonsense", "Enter a valid 12-digit Aadhaar or 10-character PAN.")]
    [InlineData("pan", "******234F", null)]
    public void Validate_optional_kyc(string type, string number, string? expected) =>
        Assert.Equal(expected, CustomerKyc.Validate(type, number));

    [Fact]
    public void ComplianceModel_resets_flag_when_gstin_edited()
    {
        var model = new CustomerComplianceModel();
        model.IsRegistered = true;
        model.MarkValidated("06AACCG0527D1Z8");
        Assert.True(model.GstinValidated);

        model.OnGstinEdited("33AAACC1206D1ZN");
        Assert.False(model.GstinValidated);
    }

    [Fact]
    public void ComplianceModel_requires_gstin_for_registered()
    {
        var model = new CustomerComplianceModel { IsRegistered = true };
        Assert.Contains("GSTIN", model.Validate(""));
        Assert.Null(model.Validate("06AACCG0527D1Z8"));
    }

    [Theory]
    [InlineData("123456789012", true)]
    [InlineData("1234 5678 9012", true)]
    [InlineData("1234567890123", false)]
    [InlineData("12345A", false)]
    public void IsAcceptableAadhaarPartial(string text, bool ok) =>
        Assert.Equal(ok, CustomerKyc.IsAcceptableAadhaarPartial(text));

    [Theory]
    [InlineData("A", true)]
    [InlineData("ABCDE", true)]
    [InlineData("ABCDE1234", true)]
    [InlineData("ABCDE1234F", true)]
    [InlineData("ABCDE1234F1", false)]
    [InlineData("1", false)]
    [InlineData("ABCDE12A", false)]
    [InlineData("111111111", false)]
    public void IsAcceptablePanPartial(string text, bool ok) =>
        Assert.Equal(ok, CustomerKyc.IsAcceptablePanPartial(text));

    [Fact]
    public void Aadhaar_trims_to_12_digits()
    {
        var model = new CustomerComplianceModel();
        model.IsKycAadhaar = true;
        Assert.Equal(12, model.KycMaxLength);

        model.KycNumber = "5129029330244";
        Assert.Equal("512902933024", model.KycNumber);
        Assert.Null(model.Validate(""));
    }

    [Fact]
    public void Switching_kyc_type_clears_number()
    {
        var model = new CustomerComplianceModel();
        model.IsKycAadhaar = true;
        model.KycNumber = "512902933024";
        model.IsKycPan = true;
        Assert.Equal("", model.KycNumber);
        Assert.Equal(10, model.KycMaxLength);

        model.KycNumber = "ABCDE1234F";
        model.IsKycAadhaar = true;
        Assert.Equal("", model.KycNumber);
    }

    [Fact]
    public void Validate_rejects_bad_aadhaar_and_pan_on_save()
    {
        var model = new CustomerComplianceModel { IsUnregistered = true };
        model.IsKycAadhaar = true;
        model.KycNumber = "51290293302";
        Assert.Equal("Aadhaar number must be 12 digits.", model.Validate(""));

        model.IsKycPan = true;
        // Partial PAN that typing may allow but save must reject.
        model.KycNumber = "ABCDE123";
        Assert.Equal("PAN must look like ABCDE1234F.", model.Validate(""));

        model.KycNumber = "ABCDE1234F";
        Assert.Null(model.Validate(""));
    }
}
