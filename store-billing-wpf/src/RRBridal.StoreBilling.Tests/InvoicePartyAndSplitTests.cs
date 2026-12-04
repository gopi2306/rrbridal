using System.Linq;
using MongoDB.Bson;
using RRBridal.StoreBilling.App.Services.Billing;
using RRBridal.StoreBilling.App.Services.Invoicing;
using RRBridal.StoreBilling.App.Services.Payments;
using Xunit;

namespace RRBridal.StoreBilling.Tests;

public class PaymentSplitTextTests
{
    [Fact]
    public void Format_lists_each_mode_with_amount()
    {
        var text = PaymentSplitText.Format(new (string, decimal)[] { ("Cash", 1000m), ("UPI", 2000m) });
        Assert.Equal("Cash - 1,000.00, UPI - 2,000.00", text);
    }

    [Fact]
    public void Format_skips_zero_and_blank_modes()
    {
        var text = PaymentSplitText.Format(new (string, decimal)[] { ("Cash", 0m), ("", 50m), ("Card", 500m) });
        Assert.Equal("Card - 500.00", text);
    }

    [Fact]
    public void Snap_single_mode_prints_one_part()
    {
        var snap = PaymentReceiptSnap.FromLegs(new[] { (PaymentProviderKind.Cash, 1500m) }, "Cash");
        Assert.Equal("Cash - 1,500.00", snap.FormatSplitLine());
    }

    [Fact]
    public void Snap_split_prints_cash_and_upi()
    {
        var snap = PaymentReceiptSnap.FromLegs(
            new[] { (PaymentProviderKind.Cash, 1000m), (PaymentProviderKind.Razorpay, 2000m) },
            "Split");
        Assert.Equal("Cash - 1,000.00, UPI - 2,000.00", snap.FormatSplitLine());
    }

    [Fact]
    public void Snap_preview_is_empty()
    {
        Assert.Equal("", PaymentReceiptSnap.Preview().FormatSplitLine());
    }
}

public class InvoicePartyLinesTests
{
    [Fact]
    public void From_includes_name_address_phone_gstin_and_state()
    {
        var party = InvoicePartyLines.From(
            " Meena ", "12, Main Road\nChennai - 600001", "9999999999", "33ABCDE1234F1Z5", "Tamil Nadu");

        Assert.Equal("Meena", party.Name);
        Assert.Equal(new[] { "12, Main Road", "Chennai - 600001" }, party.AddressLines);
        Assert.Equal("Phone: 9999999999", party.Phone);
        Assert.Equal("GSTIN/UIN : 33ABCDE1234F1Z5", party.GstinLine);
        Assert.Contains("Tamil Nadu", party.StateLine);
    }

    [Fact]
    public void From_without_gstin_keeps_label()
    {
        var party = InvoicePartyLines.From("Meena", "", "", "", "");
        Assert.Equal("GSTIN/UIN :", party.GstinLine);
        Assert.Empty(party.AddressLines);
        Assert.Equal("", party.Phone);
    }
}

public class CreditA4PaginationTests
{
    [Fact]
    public void Few_rows_stay_on_one_page_with_footer()
    {
        var plan = CreditA4Pagination.PlanRows(Enumerable.Repeat(20d, 5).ToList(), 400, 800, 150);

        Assert.Single(plan.Pages);
        Assert.Equal((0, 5), plan.Pages[0]);
        Assert.False(plan.FooterOnOwnPage);
        Assert.Equal(1, plan.TotalPageCount);
    }

    [Fact]
    public void Many_rows_flow_onto_extra_pages_without_losing_any()
    {
        var heights = Enumerable.Repeat(20d, 60).ToList();
        var plan = CreditA4Pagination.PlanRows(heights, 300, 800, 150);

        Assert.True(plan.Pages.Count > 1);
        Assert.Equal(15, plan.Pages[0].Count); // 300 / 20
        Assert.Equal(60, plan.Pages.Sum(p => p.Count));

        var next = 0;
        foreach (var (start, count) in plan.Pages)
        {
            Assert.Equal(next, start);
            next += count;
        }
    }

    [Fact]
    public void Footer_moves_to_own_page_when_last_page_is_full()
    {
        // 15 rows of 20 fill the 300 first page exactly; no space left for the footer.
        var plan = CreditA4Pagination.PlanRows(Enumerable.Repeat(20d, 15).ToList(), 300, 800, 100);

        Assert.Single(plan.Pages);
        Assert.True(plan.FooterOnOwnPage);
        Assert.Equal(2, plan.TotalPageCount);
    }

    [Fact]
    public void Oversized_row_still_gets_a_page()
    {
        var plan = CreditA4Pagination.PlanRows(new[] { 900d, 900d }, 300, 300, 50);

        Assert.Equal(2, plan.Pages.Count);
        Assert.All(plan.Pages, p => Assert.Equal(1, p.Count));
    }

    [Fact]
    public void No_rows_gives_one_page()
    {
        var plan = CreditA4Pagination.PlanRows(new double[0], 300, 800, 100);
        Assert.Single(plan.Pages);
        Assert.False(plan.FooterOnOwnPage);
    }
}

public class CreditReceiptPartyAndLegsTests
{
    [Fact]
    public void FromCollection_carries_customer_details_and_split_legs()
    {
        var bill = new BsonDocument
        {
            { "billNo", "BILL-9" },
            { "billDate", "15-Jul-2026" },
            { "customerName", "Meena" },
            { "customerPhone", "9999999999" },
            { "customerCode", "CUST-9" },
            { "customerAddress", "12, Main Road, Chennai" },
            { "customerGstin", "33ABCDE1234F1Z5" },
            { "customerState", "Tamil Nadu" },
            { "posCounter", "1" },
            { "payable", 4149.0 },
            {
                "lines", new BsonArray
                {
                    new BsonDocument
                    {
                        { "lineNo", 1 }, { "description", "Item" }, { "qty", 1 },
                        { "rate", 4149.0 }, { "amount", 4149.0 }, { "revisedInclusiveAmount", 4149.0 },
                    },
                }
            },
            {
                "creditBilling", CreditBillDocumentReader.BuildCreditBillingDocument(
                    4149m, 1000m, 4000m, creditCustomer: true,
                    new BsonArray
                    {
                        new BsonDocument
                        {
                            { "kind", "partial" },
                            { "receivedAtUtc", "2026-07-15T12:00:00Z" },
                            { "amount", 3000 },
                            { "mode", "Split" },
                            { "receivedBy", "Admin" },
                            { "receiptNo", "RCPT-9" },
                        },
                    })
            },
        };

        var receipt = new BsonDocument
        {
            { "receiptNo", "RCPT-9" },
            { "amount", 3000 },
            { "mode", "Split" },
            {
                "legs", new BsonArray
                {
                    new BsonDocument { { "mode", "Cash" }, { "amount", 1000 }, { "reference", "" } },
                    new BsonDocument { { "mode", "UPI" }, { "amount", 2000 }, { "reference", "T1" } },
                }
            },
            { "balanceDue", 149 },
            { "amountPaid", 4000 },
            { "receivedBy", "Admin" },
            { "createdAtUtc", "2026-07-15T12:00:00Z" },
        };

        var input = CreditReceiptMapper.FromCollection(
            bill, receipt, new StoreProfile { StoreName = "RR Bridal" }, charWidth: 48);

        Assert.Equal("12, Main Road, Chennai", input.CustomerAddress);
        Assert.Equal("33ABCDE1234F1Z5", input.CustomerGstin);
        Assert.Equal("Tamil Nadu", input.CustomerState);
        Assert.Equal("Cash - 1,000.00, UPI - 2,000.00", input.PaymentLine);
    }

    [Fact]
    public void FromCollection_old_receipt_without_legs_uses_single_mode()
    {
        var bill = new BsonDocument
        {
            { "billNo", "BILL-1" },
            { "billDate", "15-Jul-2026" },
            { "customerName", "Test" },
            { "payable", 1000.0 },
            { "lines", new BsonArray() },
            {
                "creditBilling", CreditBillDocumentReader.BuildCreditBillingDocument(
                    1000m, 0m, 500m, creditCustomer: true, new BsonArray())
            },
        };
        var receipt = new BsonDocument
        {
            { "receiptNo", "R1" },
            { "amount", 500 },
            { "mode", "Cash" },
            { "balanceDue", 500 },
            { "amountPaid", 500 },
            { "receivedBy", "Admin" },
            { "createdAtUtc", "2026-07-15T12:00:00Z" },
        };

        var input = CreditReceiptMapper.FromCollection(
            bill, receipt, new StoreProfile { StoreName = "RR Bridal" }, charWidth: 48);

        Assert.Equal("Cash - 500.00", input.PaymentLine);
    }
}

public class CreditA4DocumentPaginationTests
{
    private static int CountPages(int lineCount)
    {
        var count = 0;
        var thread = new System.Threading.Thread(() =>
        {
            var lines = Enumerable.Range(1, lineCount)
                .Select(i => new CreditReceiptLine { LineNo = i, Description = $"Item {i}", Qty = 1, Rate = 100m, Amount = 100m })
                .ToList();
            var input = new CreditReceiptPrintInput
            {
                Kind = CreditReceiptKind.CreditInvoiceAtPost,
                Store = new StoreProfile { StoreName = "RR Bridal" },
                BillNo = "BILL-1",
                CustomerName = "Meena",
                CustomerAddress = "12, Main Road, Chennai",
                CustomerGstin = "33ABCDE1234F1Z5",
                CustomerState = "Tamil Nadu",
                PaymentLegs = new (string, decimal)[] { ("Cash", 1000m), ("UPI", 2000m) },
                Lines = lines,
            };
            var doc = CreditA4DocumentBuilder.Create(input);
            count = 1 + doc.Blocks.OfType<System.Windows.Documents.Section>().Count();
        });
        thread.SetApartmentState(System.Threading.ApartmentState.STA);
        thread.Start();
        thread.Join();
        return count;
    }

    [Fact]
    public void Short_invoice_is_one_page() => Assert.Equal(1, CountPages(3));

    [Fact]
    public void Long_invoice_paginates_onto_extra_pages() => Assert.True(CountPages(80) > 1);
}

public class TaxInvoiceRealisticPaginationTests
{
    private static (int Pages, string Caps) Build(int lineCount)
    {
        var pages = 0;
        var t = new System.Threading.Thread(() =>
        {
            var lines = Enumerable.Range(1, lineCount).Select(i => new InvoiceLineSnap
            {
                LineNo = i,
                Description = $"3 PCS SUIT-PARTY WEAR SUIT-ANARKALI-M TO XXL-SKU-{i:00000} PARTY WEAR COLLECTION",
                Hsn = "6204", Qty = 1, Mrp = 995, Rate = 995, Amount = 995, TaxableAmount = 970,
            }).ToList();
            var input = new ThermalInvoiceInput
            {
                Store = new StoreProfile
                {
                    StoreName = "BILAL TEXTILES SECUNDERABAD",
                    Address = "Nallagutta, Ramgopalpet, Secunderabad, Hyderabad, Telangana - 500003\nHyderabad, Telangana\n500003",
                    Gstin = "36DHPPM4427L2ZP", StateName = "Telangana",
                    CustomerCarePhone = "+91 90007 40303", CustomerCarePhone2 = "9000710303",
                    TermsAndConditions = "1.GST will be charged as applicable under prevailing GST laws.\n2.Please verify goods, quantity, colour, design and condition before accepting delivery. Discrepancies must be reported immediately.\n3.Returns, exchanges, cancellations and refunds are subject to our policy and applicable GST rules. Please retain the original invoice.\n4.All disputes are subject to Hyderabad, Telangana jurisdiction.\n2. Exchange is allowed within 14 days from the date of purchase.\n3. No exchange will be accepted after 14 days.\n4. No Refunds & No Returns under any circumstances.",
                },
                UserName = "7C8A0175 - ALI", Time = "18:45", Counter = "1", BillDate = "02-DEC-2026",
                BillNo = "002656", CustomerName = "gopi", CustomerPhone = "9080405673",
                Lines = lines,
            };
            var doc = TaxInvoiceA4DocumentBuilder.Create(input);
            pages = 1 + doc.Blocks.OfType<System.Windows.Documents.Section>().Count();
        });
        t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start(); t.Join();
        return (pages, "");
    }

    [Fact]
    public void Sixteen_wrapped_lines_with_long_terms_fit_one_page() => Assert.Equal(1, Build(16).Pages);

    [Fact]
    public void Very_long_bill_paginates() => Assert.True(Build(80).Pages >= 2);
}


public class SaleReturnA4Tests
{
    private static ThermalSaleReturnInput Input(int lineCount, bool creditNote = true) => new()
    {
        Store = new StoreProfile { StoreName = "RR Bridal" },
        ReturnNo = "RET-1",
        OriginalBillNo = "BILL-1",
        UserName = "Admin",
        Counter = "1",
        ReturnDate = "06/10/26",
        ReturnTime = "2:07PM",
        ReturnModeLabel = creditNote ? "Credit Note" : "Cash",
        CreditNoteNo = creditNote ? "CN-RET-1" : null,
        Lines = Enumerable.Range(1, lineCount)
            .Select(i => new SaleReturnLineSnap { Description = $"Item {i} party wear suit", Qty = 1, Rate = 750m, Amount = 750m })
            .ToList(),
        TotalQty = lineCount,
        ItemCount = lineCount,
        GrossAmount = 750m * lineCount,
        ReturnAmount = 750m * lineCount,
    };

    private static T OnSta<T>(System.Func<T> f)
    {
        T result = default!;
        var t = new System.Threading.Thread(() => result = f());
        t.SetApartmentState(System.Threading.ApartmentState.STA);
        t.Start();
        t.Join();
        return result;
    }

    [Fact]
    public void Titles_follow_credit_note_or_return()
    {
        Assert.Equal("CREDIT NOTE", SaleReturnA4DocumentBuilder.DocumentTitle(Input(1, creditNote: true)));
        Assert.Equal("SALES RETURN", SaleReturnA4DocumentBuilder.DocumentTitle(Input(1, creditNote: false)));
    }

    [Fact]
    public void Short_return_is_one_page() =>
        Assert.Equal(1, OnSta(() => 1 + SaleReturnA4DocumentBuilder.Create(Input(3)).Blocks
            .OfType<System.Windows.Documents.Section>().Count()));

    [Fact]
    public void Long_return_continues_on_extra_pages() =>
        Assert.True(OnSta(() => 1 + SaleReturnA4DocumentBuilder.Create(Input(90)).Blocks
            .OfType<System.Windows.Documents.Section>().Count()) > 1);

    [Fact]
    public void Credit_note_format_defaults_to_thermal_and_syncs_to_central()
    {
        var print = new ReceiptPrintSettings();
        Assert.Equal(CreditNotePrintFormat.Thermal, print.CreditNotePrintFormat);

        print.CreditNotePrintFormat = CreditNotePrintFormat.A4;
        var json = System.Text.Json.JsonSerializer.Serialize(ReceiptConfigSyncService.BuildCentralReceiptPrintPayload(print));
        Assert.Contains("\"creditNotePrintFormat\":\"A4\"", json);
    }
}
