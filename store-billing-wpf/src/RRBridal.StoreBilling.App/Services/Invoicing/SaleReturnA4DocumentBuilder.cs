using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

/// <summary>
/// A4 credit note / sales return template. Same data as the thermal receipt, laid out on A4 with the store
/// header, return details, items table, tax summary and (optionally) the credit-note barcode.
/// Long returns continue on extra A4 pages with the column header repeated; totals sit on the last page.
/// </summary>
public static class SaleReturnA4DocumentBuilder
{
    private static readonly CultureInfo In = CultureInfo.GetCultureInfo("en-IN");
    private static readonly Brush Line = Brushes.Black;
    private const double PageWidthMm = 210;
    private const double PageHeightMm = 297;
    private const double MarginMm = 14;
    private const double ItemsBottomMargin = 12;

    public static bool IsCreditNote(ThermalSaleReturnInput input) =>
        string.Equals(input.ReturnModeLabel, "Credit Note", StringComparison.OrdinalIgnoreCase)
        || !string.IsNullOrWhiteSpace(input.CreditNoteNo);

    public static string DocumentTitle(ThermalSaleReturnInput input) =>
        IsCreditNote(input) ? "CREDIT NOTE" : "SALES RETURN";

    public static FlowDocument Create(ThermalSaleReturnInput input, ImageSource? barcode = null)
    {
        var pageWidth = InvoiceImageScaling.MmToPx(PageWidthMm);
        var pageHeight = InvoiceImageScaling.MmToPx(PageHeightMm);
        var margin = InvoiceImageScaling.MmToPx(MarginMm);
        var contentWidth = pageWidth - margin * 2;

        var doc = new FlowDocument
        {
            PageWidth = pageWidth,
            PageHeight = pageHeight,
            PagePadding = new Thickness(0),
            ColumnWidth = pageWidth,
            IsColumnWidthFlexible = false,
            IsOptimalParagraphEnabled = false,
            FontFamily = new FontFamily("Segoe UI"),
            Background = Brushes.White,
        };

        var pages = BuildPages(input, barcode, pageWidth, pageHeight, margin, contentWidth);
        for (var i = 0; i < pages.Count; i++)
        {
            if (i == 0)
            {
                doc.Blocks.Add(new BlockUIContainer(pages[i]));
            }
            else
            {
                var section = new Section { BreakPageBefore = true };
                section.Blocks.Add(new BlockUIContainer(pages[i]));
                doc.Blocks.Add(section);
            }
        }

        return doc;
    }

    internal static IReadOnlyList<FrameworkElement> BuildPages(
        ThermalSaleReturnInput input,
        ImageSource? barcode,
        double pageWidth,
        double pageHeight,
        double margin,
        double contentWidth)
    {
        const double safety = 6;
        var available = pageHeight - margin * 2 - safety;
        var tableWidth = contentWidth - 2;

        var rows = BuildItemRows(input);
        var rowHeights = rows.Select(r => MeasureHeight(r, tableWidth)).ToList();

        var firstHeaderH = MeasureHeight(Header(input, contentWidth, "Page 1 of 9"), contentWidth);
        var metaH = MeasureHeight(MetaSection(input, contentWidth), contentWidth);
        var contHeaderH = MeasureHeight(ContinuationHeader(input, contentWidth, "Page 2 of 9"), contentWidth);
        var chromeH = MeasureHeight(Label("ITEMS (continued)"), contentWidth)
            + MeasureHeight(Row("Item", "Qty", "Rate", "Amount", isHeader: true), tableWidth)
            + 2
            + ItemsBottomMargin;

        var totals = TotalsBlock(input, contentWidth);
        var note = RedeemNote(input);
        var barcodeElement = BarcodeBlock(input, barcode);
        var footerH = MeasureHeight(totals, contentWidth)
            + (note == null ? 0 : MeasureHeight(note, contentWidth))
            + (barcodeElement == null ? 0 : MeasureHeight(barcodeElement, contentWidth));

        var plan = CreditA4Pagination.PlanRows(
            rowHeights,
            available - firstHeaderH - metaH - chromeH,
            available - contHeaderH - chromeH,
            footerH);

        var total = plan.TotalPageCount;
        var pages = new List<FrameworkElement>(total);
        for (var p = 0; p < total; p++)
        {
            var label = total > 1 ? $"Page {p + 1} of {total}" : "";
            var stack = new StackPanel { Width = contentWidth };
            var root = new Border
            {
                Width = pageWidth,
                Height = pageHeight,
                Background = Brushes.White,
                Padding = new Thickness(margin),
                Child = stack,
            };

            if (p == 0)
            {
                stack.Children.Add(Header(input, contentWidth, label));
                stack.Children.Add(MetaSection(input, contentWidth));
            }
            else
            {
                stack.Children.Add(ContinuationHeader(input, contentWidth, label));
            }

            if (p < plan.Pages.Count)
            {
                var (start, count) = plan.Pages[p];
                stack.Children.Add(ItemsPanel(rows.GetRange(start, count), contentWidth, continued: p > 0));
            }

            var isFooterPage = plan.FooterOnOwnPage ? p == total - 1 : p == plan.Pages.Count - 1;
            if (isFooterPage)
            {
                stack.Children.Add(totals);
                if (note != null)
                    stack.Children.Add(note);
                if (barcodeElement != null)
                    stack.Children.Add(barcodeElement);
            }

            pages.Add(root);
        }

        return pages;
    }

    private static double MeasureHeight(FrameworkElement element, double width)
    {
        element.Measure(new Size(width, double.PositiveInfinity));
        return element.DesiredSize.Height;
    }

    private static FrameworkElement Header(ThermalSaleReturnInput input, double width, string pageLabel)
    {
        var grid = new Grid { Width = width, Margin = new Thickness(0, 0, 0, 12) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.4, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var s = input.Store;
        var left = new StackPanel();
        left.Children.Add(new TextBlock { Text = s.StoreName, FontSize = 18, FontWeight = FontWeights.Bold });
        if (!string.IsNullOrWhiteSpace(s.Address))
            left.Children.Add(new TextBlock { Text = s.Address, FontSize = 11, TextWrapping = TextWrapping.Wrap });
        if (!string.IsNullOrWhiteSpace(s.CustomerCarePhone))
            left.Children.Add(new TextBlock { Text = $"Ph: {s.CustomerCarePhone}", FontSize = 11 });
        if (!string.IsNullOrWhiteSpace(s.Gstin))
            left.Children.Add(new TextBlock { Text = $"GSTIN: {s.Gstin}", FontSize = 11 });
        Grid.SetColumn(left, 0);
        grid.Children.Add(left);

        var right = new StackPanel { HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top };
        right.Children.Add(new TextBlock
        {
            Text = DocumentTitle(input),
            FontSize = 16,
            FontWeight = FontWeights.Bold,
            TextAlignment = TextAlignment.Right,
        });
        if (input.IsDuplicateCopy)
        {
            right.Children.Add(new TextBlock
            {
                Text = "*** DUPLICATE ***",
                FontSize = 12,
                FontWeight = FontWeights.Bold,
                Foreground = Brushes.DimGray,
                TextAlignment = TextAlignment.Right,
                Margin = new Thickness(0, 4, 0, 0),
            });
        }

        if (input.IsLegacy)
        {
            right.Children.Add(new TextBlock
            {
                Text = "(Pre-system invoice)",
                FontSize = 11,
                TextAlignment = TextAlignment.Right,
            });
        }

        if (!string.IsNullOrEmpty(pageLabel))
        {
            right.Children.Add(new TextBlock
            {
                Text = pageLabel,
                FontSize = 11,
                TextAlignment = TextAlignment.Right,
                Margin = new Thickness(0, 4, 0, 0),
            });
        }

        Grid.SetColumn(right, 1);
        grid.Children.Add(right);
        return grid;
    }

    private static FrameworkElement ContinuationHeader(ThermalSaleReturnInput input, double width, string pageLabel)
    {
        var grid = new Grid { Width = width, Margin = new Thickness(0, 0, 0, 12) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var left = new TextBlock
        {
            Text = $"{input.Store.StoreName} — {DocumentTitle(input)} (Continued) — {input.ReturnNo}",
            FontSize = 12,
            FontWeight = FontWeights.Bold,
            TextWrapping = TextWrapping.Wrap,
        };
        Grid.SetColumn(left, 0);
        grid.Children.Add(left);

        var right = new TextBlock
        {
            Text = pageLabel,
            FontSize = 11,
            TextAlignment = TextAlignment.Right,
            Margin = new Thickness(12, 0, 0, 0),
        };
        Grid.SetColumn(right, 1);
        grid.Children.Add(right);
        return grid;
    }

    private static FrameworkElement MetaSection(ThermalSaleReturnInput input, double width)
    {
        var grid = new Grid { Width = width };
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition());

        var leftRows = new StackPanel();
        leftRows.Children.Add(Label("RETURN DETAILS"));
        leftRows.Children.Add(MetaRow(IsCreditNote(input) ? "Credit note no" : "Return no", IsCreditNote(input) && !string.IsNullOrWhiteSpace(input.CreditNoteNo) ? input.CreditNoteNo! : input.ReturnNo));
        if (IsCreditNote(input) && !string.IsNullOrWhiteSpace(input.CreditNoteNo))
            leftRows.Children.Add(MetaRow("Return no", input.ReturnNo));
        leftRows.Children.Add(MetaRow("Original bill", input.OriginalBillNo));
        if (input.IsLegacy && !string.IsNullOrWhiteSpace(input.OriginalBillDateDisplay))
            leftRows.Children.Add(MetaRow("Invoice date", input.OriginalBillDateDisplay!));
        var leftCell = CellBorder(leftRows, new Thickness(0, 0, 1, 0), new Thickness(8));
        Grid.SetColumn(leftCell, 0);
        grid.Children.Add(leftCell);

        var rightRows = new StackPanel();
        rightRows.Children.Add(MetaRow("Date", $"{input.ReturnDate} {input.ReturnTime}".Trim()));
        rightRows.Children.Add(MetaRow("Mode", input.ReturnModeLabel));
        rightRows.Children.Add(MetaRow("User", input.UserName));
        rightRows.Children.Add(MetaRow("Counter", input.Counter));
        var rightCell = CellBorder(rightRows, new Thickness(0), new Thickness(8));
        Grid.SetColumn(rightCell, 1);
        grid.Children.Add(rightCell);

        return SectionBorder(grid, new Thickness(0, 0, 0, 12));
    }

    private static List<FrameworkElement> BuildItemRows(ThermalSaleReturnInput input)
    {
        var rows = new List<FrameworkElement>();
        if (input.Lines.Count == 0)
        {
            rows.Add(EmptyRow("(No line items)"));
            return rows;
        }

        foreach (var line in input.Lines)
        {
            rows.Add(Row(
                line.Description,
                line.Qty.ToString("0.###", In),
                line.Rate.ToString("N2", In),
                line.Amount.ToString("N2", In),
                isHeader: false));
        }

        return rows;
    }

    private static FrameworkElement ItemsPanel(IReadOnlyList<FrameworkElement> rows, double width, bool continued)
    {
        var panel = new StackPanel { Width = width, Margin = new Thickness(0, 0, 0, ItemsBottomMargin) };
        panel.Children.Add(Label(continued ? "ITEMS (continued)" : "ITEMS"));

        var table = new StackPanel();
        table.Children.Add(Row("Item", "Qty", "Rate", "Amount", isHeader: true));
        foreach (var row in rows)
            table.Children.Add(row);

        panel.Children.Add(SectionBorder(table, new Thickness(0)));
        return panel;
    }

    private static FrameworkElement TotalsBlock(ThermalSaleReturnInput input, double width)
    {
        var stack = new StackPanel();
        stack.Children.Add(TotalRow("Total qty", input.TotalQty.ToString("0.###", In), false));
        stack.Children.Add(TotalRow("Total items", input.ItemCount.ToString(In), false));
        stack.Children.Add(TotalRow("Gross amount", input.GrossAmount.ToString("N2", In), false));
        if (input.IsInterState)
        {
            stack.Children.Add(TotalRow("IGST", input.IgstTotal.ToString("N2", In), false));
        }
        else
        {
            stack.Children.Add(TotalRow("CGST", input.CgstTotal.ToString("N2", In), false));
            stack.Children.Add(TotalRow("SGST", input.SgstTotal.ToString("N2", In), false));
        }

        stack.Children.Add(TotalRow("Return amount", input.ReturnAmount.ToString("N2", In), true));
        if (input.CashRefunded > 0)
            stack.Children.Add(TotalRow("Cash refunded", input.CashRefunded.ToString("N2", In), false));

        var bordered = SectionBorder(stack, new Thickness(0, 0, 0, 12), new Thickness(8));
        bordered.Width = width * 0.45;
        bordered.HorizontalAlignment = HorizontalAlignment.Right;
        return bordered;
    }

    private static FrameworkElement? RedeemNote(ThermalSaleReturnInput input) =>
        string.IsNullOrWhiteSpace(input.CreditNoteNo)
            ? null
            : new TextBlock
            {
                Text = "Redeemable on billing against this credit note.",
                FontSize = 11,
                FontStyle = FontStyles.Italic,
                Margin = new Thickness(0, 0, 0, 8),
            };

    private static FrameworkElement? BarcodeBlock(ThermalSaleReturnInput input, ImageSource? barcode)
    {
        if (barcode == null)
            return null;

        var panel = new StackPanel { HorizontalAlignment = HorizontalAlignment.Left };
        panel.Children.Add(new Image
        {
            Source = barcode,
            Height = 54,
            Stretch = Stretch.Uniform,
            HorizontalAlignment = HorizontalAlignment.Left,
        });
        var label = !string.IsNullOrWhiteSpace(input.CreditNoteNo) ? input.CreditNoteNo! : input.ReturnNo;
        panel.Children.Add(new TextBlock { Text = label, FontSize = 10, Margin = new Thickness(0, 2, 0, 0) });
        return panel;
    }

    private static FrameworkElement Row(string item, string qty, string rate, string amount, bool isHeader)
    {
        var g = new Grid();
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(2.4, GridUnitType.Star) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.6, GridUnitType.Star) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.8, GridUnitType.Star) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.8, GridUnitType.Star) });

        AddCell(g, 0, item, TextAlignment.Left, isHeader, rightBorder: true);
        AddCell(g, 1, qty, TextAlignment.Right, isHeader, rightBorder: true);
        AddCell(g, 2, rate, TextAlignment.Right, isHeader, rightBorder: true);
        AddCell(g, 3, amount, TextAlignment.Right, isHeader, rightBorder: false);
        return g;
    }

    private static FrameworkElement EmptyRow(string message)
    {
        var g = new Grid();
        g.Children.Add(new Border
        {
            Padding = new Thickness(6),
            Child = new TextBlock { Text = message, FontSize = 11, Foreground = Brushes.Gray },
        });
        return g;
    }

    private static void AddCell(Grid g, int col, string text, TextAlignment align, bool isHeader, bool rightBorder)
    {
        var cell = new Border
        {
            BorderBrush = Line,
            BorderThickness = new Thickness(0, 0, rightBorder ? 1 : 0, isHeader ? 1 : 0),
            Padding = new Thickness(6, 4, 6, 4),
            SnapsToDevicePixels = true,
            Child = new TextBlock
            {
                Text = text ?? "",
                FontSize = 11,
                FontWeight = isHeader ? FontWeights.SemiBold : FontWeights.Normal,
                TextAlignment = align,
                TextWrapping = TextWrapping.Wrap,
            },
        };
        Grid.SetColumn(cell, col);
        g.Children.Add(cell);
    }

    private static Border SectionBorder(UIElement child, Thickness? margin = null, Thickness? padding = null) => new()
    {
        BorderBrush = Line,
        BorderThickness = new Thickness(1),
        Padding = padding ?? new Thickness(0),
        Margin = margin ?? new Thickness(0),
        SnapsToDevicePixels = true,
        Child = child,
    };

    private static Border CellBorder(UIElement child, Thickness border, Thickness padding) => new()
    {
        BorderBrush = Line,
        BorderThickness = border,
        Padding = padding,
        SnapsToDevicePixels = true,
        VerticalAlignment = VerticalAlignment.Stretch,
        Child = child,
    };

    private static TextBlock Label(string text) => new()
    {
        Text = text,
        FontSize = 12,
        FontWeight = FontWeights.Bold,
        Margin = new Thickness(0, 0, 0, 4),
    };

    private static FrameworkElement MetaRow(string label, string value)
    {
        var g = new Grid { Margin = new Thickness(0, 0, 0, 4) };
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(100) });
        g.ColumnDefinitions.Add(new ColumnDefinition());
        var l = new TextBlock { Text = label, FontSize = 11, Foreground = Brushes.DimGray };
        var v = new TextBlock { Text = value, FontSize = 11, FontWeight = FontWeights.SemiBold, TextWrapping = TextWrapping.Wrap };
        Grid.SetColumn(v, 1);
        g.Children.Add(l);
        g.Children.Add(v);
        return g;
    }

    private static FrameworkElement TotalRow(string label, string value, bool emphasis)
    {
        var g = new Grid { Margin = new Thickness(0, 0, 0, 4) };
        g.ColumnDefinitions.Add(new ColumnDefinition());
        g.ColumnDefinitions.Add(new ColumnDefinition());
        var weight = emphasis ? FontWeights.Bold : FontWeights.Normal;
        var l = new TextBlock { Text = label, FontSize = 11, FontWeight = weight };
        var v = new TextBlock { Text = value, FontSize = 11, FontWeight = weight, TextAlignment = TextAlignment.Right };
        Grid.SetColumn(v, 1);
        g.Children.Add(l);
        g.Children.Add(v);
        return g;
    }
}
