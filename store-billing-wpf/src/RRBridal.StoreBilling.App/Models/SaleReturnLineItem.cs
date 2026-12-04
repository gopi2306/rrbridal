using System;

using CommunityToolkit.Mvvm.ComponentModel;

using RRBridal.StoreBilling.App.Services.Billing;



namespace RRBridal.StoreBilling.App.Models;



public partial class SaleReturnLineItem : ObservableObject

{

    [ObservableProperty] private bool _isSelected;

    [ObservableProperty] private decimal _returnQty;



    public int LineNo { get; init; }

    public string ProductCode { get; init; } = "";

    public string Description { get; init; } = "";

    public decimal OriginalQty { get; init; }

    public decimal Rate { get; init; }

    public decimal TaxPercent { get; init; }

    public bool IsIgst { get; init; }

    public decimal OriginalItemDiscount { get; init; }

    public decimal OriginalCashDiscount { get; init; }



    /// <summary>Tax-inclusive amount paid on the original bill for full line qty.</summary>

    public decimal OriginalPaidInclusive { get; init; }

    [ObservableProperty] private decimal _previouslyReturnedQty;

    /// <summary>
    /// When true, return quantity can be any amount up to the remaining quantity.
    /// When false, the line can be returned only once, for its full original quantity.
    /// </summary>
    public bool AllowPartialQty { get; set; } = true;

    public decimal MaxReturnableQty =>
        AllowPartialQty
            ? Math.Max(0, OriginalQty - PreviouslyReturnedQty)
            : PreviouslyReturnedQty > 0 ? 0 : Math.Max(0, OriginalQty);

    public bool CanSelect => MaxReturnableQty > 0;

    public void ApplyReturnPolicy(bool allowPartialQty)
    {
        AllowPartialQty = allowPartialQty;
        OnPropertyChanged(nameof(MaxReturnableQty));
        OnPropertyChanged(nameof(CanSelect));
        if (!CanSelect)
        {
            if (IsSelected)
                IsSelected = false;
            else if (ReturnQty != 0)
                ReturnQty = 0;
            return;
        }

        if (!AllowPartialQty && IsSelected && ReturnQty != OriginalQty)
            ReturnQty = OriginalQty;
        else if (AllowPartialQty && IsSelected && ReturnQty > MaxReturnableQty)
            ReturnQty = MaxReturnableQty;
    }

    private decimal ReturnRatio => OriginalQty > 0 ? ReturnQty / OriginalQty : 0m;



    public decimal ReturnItemDiscount =>
        MoneyMath.RoundAmount(OriginalItemDiscount * ReturnRatio);

    public decimal ReturnCashDiscount =>
        MoneyMath.RoundAmount(OriginalCashDiscount * ReturnRatio);



    public decimal ReturnDiscountAmount => ReturnItemDiscount + ReturnCashDiscount;



    /// <summary>Proportional tax-inclusive refund (matches billing payable for returned qty).</summary>

    public decimal ReturnInclusive =>
        MoneyMath.RoundAmount(OriginalPaidInclusive * ReturnRatio);



    /// <summary>Pre-discount inclusive value for summary display.</summary>

    public decimal GrossReturnAmount => ReturnInclusive + ReturnDiscountAmount;



    private GstTaxBreakdown ReturnBreakdown =>

        BillingDiscountCalculator.ReverseSplitFromInclusive(ReturnInclusive, TaxPercent, IsIgst);



    public decimal TaxableReturnAmount => ReturnBreakdown.Taxable;



    public decimal ReturnAmount => TaxableReturnAmount;



    public decimal CgstPercent => IsIgst ? 0m : Math.Round(TaxPercent / 2m, 2);

    public decimal SgstPercent => IsIgst ? 0m : Math.Round(TaxPercent / 2m, 2);

    public decimal IgstPercent => IsIgst ? TaxPercent : 0m;



    public decimal CgstAmount => ReturnBreakdown.Cgst;

    public decimal SgstAmount => ReturnBreakdown.Sgst;

    public decimal IgstAmount => ReturnBreakdown.Igst;

    public decimal TaxAmount => ReturnBreakdown.TotalTax;



    public decimal LineReturnTotal => ReturnInclusive;



    partial void OnIsSelectedChanged(bool value)
    {
        if (!CanSelect)
        {
            if (value)
                IsSelected = false;
            ReturnQty = 0;
            return;
        }

        if (!AllowPartialQty)
        {
            ReturnQty = value ? OriginalQty : 0;
            NotifyReturnCalculatedProperties();
            return;
        }

        ReturnQty = value
            ? ReturnQty <= 0 ? MaxReturnableQty : Math.Min(ReturnQty, MaxReturnableQty)
            : 0;

        NotifyReturnCalculatedProperties();
    }

    partial void OnReturnQtyChanged(decimal value)
    {
        if (!AllowPartialQty)
        {
            var required = IsSelected && CanSelect ? OriginalQty : 0;
            if (value != required)
            {
                ReturnQty = required;
                return;
            }

            NotifyReturnCalculatedProperties();
            return;
        }

        if (value < 0)
        {
            ReturnQty = 0;
            return;
        }

        if (value > MaxReturnableQty)
        {
            ReturnQty = MaxReturnableQty;
            return;
        }

        NotifyReturnCalculatedProperties();
    }

    partial void OnPreviouslyReturnedQtyChanged(decimal value)
    {
        OnPropertyChanged(nameof(MaxReturnableQty));
        OnPropertyChanged(nameof(CanSelect));
        if (!CanSelect)
        {
            IsSelected = false;
            ReturnQty = 0;
        }
        else if (ReturnQty > MaxReturnableQty)
            ReturnQty = MaxReturnableQty;
    }



    private void NotifyReturnCalculatedProperties()

    {

        OnPropertyChanged(nameof(ReturnItemDiscount));

        OnPropertyChanged(nameof(ReturnCashDiscount));

        OnPropertyChanged(nameof(ReturnDiscountAmount));

        OnPropertyChanged(nameof(ReturnInclusive));

        OnPropertyChanged(nameof(GrossReturnAmount));

        OnPropertyChanged(nameof(TaxableReturnAmount));

        OnPropertyChanged(nameof(ReturnAmount));

        OnPropertyChanged(nameof(CgstAmount));

        OnPropertyChanged(nameof(SgstAmount));

        OnPropertyChanged(nameof(IgstAmount));

        OnPropertyChanged(nameof(TaxAmount));

        OnPropertyChanged(nameof(LineReturnTotal));

    }

}


