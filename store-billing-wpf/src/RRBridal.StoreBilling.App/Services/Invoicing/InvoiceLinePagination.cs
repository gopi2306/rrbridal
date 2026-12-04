using System;
using System.Collections.Generic;
using System.Linq;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>Splits invoice line items into pages.</summary>
public static class InvoiceLinePagination
{
    public const int MinLinesPerPage = 1;
    public const int MaxLinesPerPage = 28;

    public static IReadOnlyList<InvoiceLineSnap> ActiveLines(ThermalInvoiceInput input) =>
        input.Lines.Where(l => l.Amount > 0 || l.TaxableAmount > 0).ToList();

    public static int ClampLinesPerPage(int perPage)
    {
        if (perPage < MinLinesPerPage) return MinLinesPerPage;
        if (perPage > MaxLinesPerPage) return MaxLinesPerPage;
        return perPage;
    }

    public static List<IReadOnlyList<InvoiceLineSnap>> ChunkLines(IReadOnlyList<InvoiceLineSnap> lines, int perPage)
    {
        perPage = ClampLinesPerPage(perPage);
        if (lines.Count == 0)
            return new List<IReadOnlyList<InvoiceLineSnap>> { Array.Empty<InvoiceLineSnap>() };

        var chunks = new List<IReadOnlyList<InvoiceLineSnap>>();
        for (var i = 0; i < lines.Count; i += perPage)
        {
            var take = Math.Min(perPage, lines.Count - i);
            chunks.Add(lines.Skip(i).Take(take).ToList());
        }

        return chunks;
    }

    /// <summary>
    /// Prefers a single page when line count fits with the totals footer
    /// (<paramref name="lastPageMax"/>). Only paginates when items exceed that —
    /// then fills each prior page to <paramref name="pageMax"/> and keeps the footer
    /// on the last page (possibly a footer-only page when the prior page holds all items).
    /// </summary>
    /// <summary>
    /// Splits lines using row capacities that come from measured page space, so the totals footer sits
    /// right under the last item whenever it fits, and only moves to another page when it truly does not.
    /// </summary>
    /// <param name="firstCap">Rows that fit on page 1 when no footer is placed there.</param>
    /// <param name="firstCapWithFooter">Rows that fit on page 1 together with the footer.</param>
    /// <param name="nextCap">Rows that fit on a continuation page without the footer.</param>
    /// <param name="nextCapWithFooter">Rows that fit on a continuation page together with the footer.</param>
    public static List<IReadOnlyList<InvoiceLineSnap>> ChunkByCapacity(
        IReadOnlyList<InvoiceLineSnap> lines,
        int firstCap,
        int firstCapWithFooter,
        int nextCap,
        int nextCapWithFooter)
    {
        if (lines.Count == 0)
            return new List<IReadOnlyList<InvoiceLineSnap>> { Array.Empty<InvoiceLineSnap>() };

        // Never let a page hold zero rows, otherwise paging could not advance.
        firstCap = Math.Max(1, firstCap);
        nextCap = Math.Max(1, nextCap);
        firstCapWithFooter = Math.Max(0, Math.Min(firstCapWithFooter, firstCap));
        nextCapWithFooter = Math.Max(0, Math.Min(nextCapWithFooter, nextCap));

        var chunks = new List<IReadOnlyList<InvoiceLineSnap>>();
        var index = 0;
        while (index < lines.Count)
        {
            var remaining = lines.Count - index;
            var first = chunks.Count == 0;
            var cap = first ? firstCap : nextCap;
            var capWithFooter = first ? firstCapWithFooter : nextCapWithFooter;

            if (remaining <= capWithFooter)
            {
                chunks.Add(lines.Skip(index).Take(remaining).ToList());
                break;
            }

            if (remaining <= cap)
            {
                // Items fit, footer does not: footer goes on its own final page.
                chunks.Add(lines.Skip(index).Take(remaining).ToList());
                chunks.Add(Array.Empty<InvoiceLineSnap>());
                break;
            }

            chunks.Add(lines.Skip(index).Take(cap).ToList());
            index += cap;
        }

        return chunks;
    }

    public static List<IReadOnlyList<InvoiceLineSnap>> ChunkLinesFillThenFooterPage(
        IReadOnlyList<InvoiceLineSnap> lines,
        int pageMax,
        int lastPageMax)
    {
        pageMax = ClampLinesPerPage(pageMax);
        lastPageMax = ClampLinesPerPage(Math.Min(lastPageMax, pageMax));

        if (lines.Count == 0)
            return new List<IReadOnlyList<InvoiceLineSnap>> { Array.Empty<InvoiceLineSnap>() };

        // Default: one page with header + lines + footer.
        if (lines.Count <= lastPageMax)
            return new List<IReadOnlyList<InvoiceLineSnap>> { lines.ToList() };

        var chunks = new List<IReadOnlyList<InvoiceLineSnap>>();
        var index = 0;
        while (index < lines.Count)
        {
            var remaining = lines.Count - index;

            if (remaining <= lastPageMax)
            {
                chunks.Add(lines.Skip(index).Take(remaining).ToList());
                break;
            }

            // Items no longer fit with footer on this page: fill with items, footer on a later page.
            if (remaining <= pageMax)
            {
                chunks.Add(lines.Skip(index).Take(remaining).ToList());
                chunks.Add(Array.Empty<InvoiceLineSnap>());
                break;
            }

            chunks.Add(lines.Skip(index).Take(pageMax).ToList());
            index += pageMax;
        }

        return chunks;
    }
}
