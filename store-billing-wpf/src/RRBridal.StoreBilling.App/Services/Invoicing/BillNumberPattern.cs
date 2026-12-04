using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

public sealed class BillNumberConfig
{
    public const string DefaultPattern = "{prefix}{yyyyMMdd}-{store}-{pos}-{seq}";

    public string Pattern { get; init; } = DefaultPattern;
    public string Prefix { get; init; } = "";
    public int PadLength { get; init; } = 4;
    public int StartFrom { get; init; } = 1;
}

public static class BillNumberPattern
{
    private static readonly string[] Known = ["prefix", "yyyyMMdd", "store", "pos", "seq"];

    public static string Format(BillNumberConfig config, string storeId, string posCounter, int seq, DateTime? when = null)
    {
        var pattern = string.IsNullOrWhiteSpace(config.Pattern) ? BillNumberConfig.DefaultPattern : config.Pattern.Trim();
        var date = when ?? DateTime.Now;
        var ymd = date.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var padded = seq.ToString(CultureInfo.InvariantCulture).PadLeft(Math.Max(1, config.PadLength), '0');
        var pos = string.IsNullOrWhiteSpace(posCounter) ? "1" : posCounter.Trim();
        var store = StoreLast3(storeId);
        return Regex.Replace(pattern, @"\{(prefix|yyyyMMdd|store|pos|seq)\}", m => m.Groups[1].Value switch
        {
            "prefix" => config.Prefix ?? "",
            "yyyyMMdd" => ymd,
            "store" => store,
            "pos" => pos,
            "seq" => padded,
            _ => "",
        });
    }

    public static bool Matches(BillNumberConfig config, string? billNo)
    {
        if (string.IsNullOrWhiteSpace(billNo)) return false;
        var pattern = string.IsNullOrWhiteSpace(config.Pattern) ? BillNumberConfig.DefaultPattern : config.Pattern.Trim();
        if (!pattern.Contains("{seq}", StringComparison.Ordinal)) return false;

        var source = new StringBuilder("^");
        var last = 0;
        foreach (Match match in Regex.Matches(pattern, @"\{([^}]+)\}"))
        {
            source.Append(Regex.Escape(pattern[last..match.Index]));
            var token = match.Groups[1].Value;
            if (Array.IndexOf(Known, token) < 0) return false;
            source.Append(token switch
            {
                "prefix" => Regex.Escape(config.Prefix ?? ""),
                "yyyyMMdd" => @"\d{8}",
                "store" => @"[A-Za-z0-9]{3}",
                "pos" => @"(?:[1-9]|[1-9]\d)",
                "seq" => $@"\d{{{Math.Max(1, config.PadLength)}}}",
                _ => "",
            });
            last = match.Index + match.Length;
        }

        source.Append(Regex.Escape(pattern[last..]));
        source.Append('$');
        return Regex.IsMatch(billNo.Trim(), source.ToString());
    }

    public static string StoreLast3(string storeId)
    {
        var s = (storeId ?? "").Trim();
        var tail = s.Length >= 3 ? s[^3..] : s;
        return tail.ToUpperInvariant().PadLeft(3, '0');
    }
}
