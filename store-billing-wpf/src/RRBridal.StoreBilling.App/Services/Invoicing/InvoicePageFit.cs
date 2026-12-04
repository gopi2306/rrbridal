namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>Scale steps tried (largest first) when a bill is just over one A4 page.</summary>
public static class InvoicePageFit
{
    public static readonly double[] ShrinkSteps = { 0.97, 0.94, 0.91, 0.88, 0.85 };
}
