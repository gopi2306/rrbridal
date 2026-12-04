using System;
using System.Collections.Generic;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>
/// Decides how credit A4 item rows are split across pages. Heights are in device-independent pixels.
/// Pure logic (no WPF) so it can be unit tested.
/// </summary>
public static class CreditA4Pagination
{
    public sealed class Plan
    {
        /// <summary>Item rows per page as (start index, count). Always at least one page.</summary>
        public required IReadOnlyList<(int Start, int Count)> Pages { get; init; }

        /// <summary>True when totals / payment / history do not fit under the last item row and need their own page.</summary>
        public required bool FooterOnOwnPage { get; init; }

        public int TotalPageCount => Pages.Count + (FooterOnOwnPage ? 1 : 0);
    }

    /// <param name="rowHeights">Measured height of every item row, in order.</param>
    /// <param name="firstPageCapacity">Space for item rows on page 1 (after header, bill-to and table chrome).</param>
    /// <param name="nextPageCapacity">Space for item rows on continuation pages.</param>
    /// <param name="footerHeight">Combined height of totals, payment line, history and thank-you blocks.</param>
    public static Plan PlanRows(
        IReadOnlyList<double> rowHeights,
        double firstPageCapacity,
        double nextPageCapacity,
        double footerHeight)
    {
        var pages = new List<(int Start, int Count)>();
        var start = 0;
        var count = 0;
        var used = 0d;

        double Capacity(int pageIndex) => pageIndex == 0 ? firstPageCapacity : nextPageCapacity;

        for (var i = 0; i < rowHeights.Count; i++)
        {
            var h = Math.Max(0d, rowHeights[i]);
            // Always keep at least one row per page so a tall row can never loop forever.
            if (count > 0 && used + h > Capacity(pages.Count))
            {
                pages.Add((start, count));
                start = i;
                count = 0;
                used = 0;
            }

            count++;
            used += h;
        }

        pages.Add((start, count));

        var remaining = Capacity(pages.Count - 1) - used;
        return new Plan
        {
            Pages = pages,
            FooterOnOwnPage = footerHeight > remaining,
        };
    }
}
