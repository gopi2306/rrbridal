using RRBridal.StoreBilling.App.Services.Customers;
using Xunit;

namespace RRBridal.StoreBilling.Tests;

public sealed class IndianStatesTests
{
    [Theory]
    [InlineData("Telangana", "Telangana", false)]
    [InlineData("telangana", "TELANGANA", false)]
    [InlineData("Jammu & Kashmir", "Jammu and Kashmir", false)]
    [InlineData("Orissa", "Odisha", false)]
    [InlineData("Telangana", "Haryana", true)]
    [InlineData("Telangana", "", false)]
    [InlineData("", "Haryana", false)]
    [InlineData("", "", false)]
    public void IsInterState_compares_normalized_names(string home, string customer, bool expected) =>
        Assert.Equal(expected, IndianStates.IsInterState(home, customer));

    [Theory]
    [InlineData("06", "Haryana")]
    [InlineData("06AACCG0527D1Z8", "Haryana")]
    [InlineData("36", "Telangana")]
    [InlineData("33", "Tamil Nadu")]
    [InlineData("xx", "")]
    public void FromGstCode_resolves_state_name(string code, string expected) =>
        Assert.Equal(expected, IndianStates.FromGstCode(code));

    [Fact]
    public void ResolveDefault_prefers_settings_then_profile_then_gstin()
    {
        Assert.Equal("Haryana", IndianStates.ResolveDefault("Haryana", "Telangana", "36AABCU9603R1ZM"));
        Assert.Equal("Telangana", IndianStates.ResolveDefault("", "Telangana", "06AACCG0527D1Z8"));
        Assert.Equal("Haryana", IndianStates.ResolveDefault("", "", "06AACCG0527D1Z8"));
        Assert.Equal("", IndianStates.ResolveDefault("", "", ""));
    }

    [Fact]
    public void Canonical_normalizes_aliases()
    {
        Assert.Equal("Odisha", IndianStates.Canonical("Orissa"));
        Assert.Equal("Puducherry", IndianStates.Canonical("Pondicherry"));
        Assert.Equal("Delhi", IndianStates.Canonical("NCT of Delhi"));
    }
}
