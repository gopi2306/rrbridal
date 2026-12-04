using System;
using System.Threading;
using System.Threading.Tasks;
using MongoDB.Bson;
using MongoDB.Driver;
using RRBridal.StoreBilling.App.Services;
using RRBridal.StoreBilling.App.Services.Api;
using RRBridal.StoreBilling.App.Services.Sync;

namespace RRBridal.StoreBilling.App.Services.Invoicing;

public sealed class BillNumberGenerator
{
    private const string CounterCollectionName = "counters";
    private const string ConfigCollectionName = "bill_number_config";

    private readonly IMongoCollection<BsonDocument> _counters;
    private readonly IMongoCollection<BsonDocument> _configDocs;
    private readonly StoreContext _store;
    private CentralOnlineModeService? _centralMode;
    private CentralStorePosClient? _storePos;
    private BillNumberConfig _config = new();

    public BillNumberGenerator(IMongoDatabase localDb, StoreContext store)
    {
        _counters = localDb.GetCollection<BsonDocument>(CounterCollectionName);
        _configDocs = localDb.GetCollection<BsonDocument>(ConfigCollectionName);
        _store = store;
    }

    public BillNumberConfig CurrentConfig => _config;

    public bool Matches(string? billNo) => BillNumberPattern.Matches(_config, billNo);

    public void ConfigureOnline(CentralOnlineModeService centralMode, CentralStorePosClient storePos)
    {
        _centralMode = centralMode;
        _storePos = storePos;
    }

    private bool IsCentralOnline => _centralMode?.IsOnlineMode == true && _storePos != null;

    public async Task<string> NextBillAsync(CancellationToken ct = default)
    {
        await RefreshConfigAsync(ct);
        if (IsCentralOnline)
            return await _storePos!.NextNumberAsync("billNo", ct);

        return await NextLocalBillAsync(ct);
    }

    public async Task RefreshConfigAsync(CancellationToken ct = default)
    {
        await LoadCachedConfigAsync(ct);
        if (!IsCentralOnline) return;
        try
        {
            var remote = await _storePos!.GetBillNumberConfigAsync(ct);
            _config = remote;
            await _configDocs.ReplaceOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", "bill_no"),
                new BsonDocument
                {
                    { "_id", "bill_no" },
                    { "pattern", remote.Pattern },
                    { "prefix", remote.Prefix },
                    { "padLength", remote.PadLength },
                    { "startFrom", remote.StartFrom },
                },
                new ReplaceOptions { IsUpsert = true },
                ct);
        }
        catch
        {
            /* keep the last cached pattern when central is unreachable */
        }
    }

    public Task<string> NextHoldAsync(CancellationToken ct = default) =>
        NextAsync("holdNo", "HOLD-", ct);

    public Task<string> NextReturnAsync(CancellationToken ct = default) =>
        NextAsync("returnNo", "RET-", ct);

    public Task<string> NextAdjustmentAsync(CancellationToken ct = default) =>
        NextAsync("adjustmentNo", "ADJ-", ct);

    public Task<string> NextDailyExpenseAsync(CancellationToken ct = default) =>
        NextAsync("expenseNo", "EXP-", ct);

    public Task<string> NextCashMovementAsync(CancellationToken ct = default) =>
        NextAsync("cashMovementNo", "CMV-", ct);

    public Task<string> NextQuotationAsync(CancellationToken ct = default) =>
        NextAsync("quotationNo", "QUOT-", ct);

    public Task<string> NextPaymentReceiptAsync(CancellationToken ct = default) =>
        NextAsync("paymentReceiptNo", "RCPT-", ct);

    public Task<string> NextCreditNoteAsync(CancellationToken ct = default) =>
        NextAsync("creditNoteNo", "CN-", ct);

    public Task<string> NextDispatchAsync(CancellationToken ct = default) =>
        NextAsync("dispatchNo", "DSP-", ct);

    public Task<string> NextDispatchBatchAsync(CancellationToken ct = default) =>
        NextAsync("dispatchBatchNo", "DBAT-", ct);

    private async Task LoadCachedConfigAsync(CancellationToken ct)
    {
        var doc = await _configDocs.Find(Builders<BsonDocument>.Filter.Eq("_id", "bill_no")).FirstOrDefaultAsync(ct);
        if (doc == null) return;
        _config = new BillNumberConfig
        {
            Pattern = doc.GetValue("pattern", BillNumberConfig.DefaultPattern).AsString,
            Prefix = doc.GetValue("prefix", "").AsString,
            PadLength = doc.GetValue("padLength", 4).ToInt32(),
            StartFrom = doc.GetValue("startFrom", 1).ToInt32(),
        };
    }

    private async Task<string> NextLocalBillAsync(CancellationToken ct)
    {
        var counterKey = $"billNo:{_store.StoreId}:{_store.DeviceId}";
        var filter = Builders<BsonDocument>.Filter.Eq("_id", counterKey);
        if (_config.StartFrom > 1)
        {
            await _counters.UpdateOneAsync(
                filter,
                Builders<BsonDocument>.Update
                    .Max("seq", _config.StartFrom - 1)
                    .SetOnInsert("_id", counterKey),
                new UpdateOptions { IsUpsert = true },
                ct);
        }

        var doc = await _counters.FindOneAndUpdateAsync(
            filter,
            Builders<BsonDocument>.Update.Inc("seq", 1),
            new FindOneAndUpdateOptions<BsonDocument>
            {
                IsUpsert = true,
                ReturnDocument = ReturnDocument.After,
            },
            ct);
        var seq = doc["seq"].ToInt32();
        return BillNumberPattern.Format(_config, _store.StoreId, _store.PosCounter.ToString(), seq);
    }

    public async Task<string> NextAsync(string counterKind, string prefix, CancellationToken ct = default)
    {
        if (IsCentralOnline)
            return await _storePos!.NextNumberAsync(counterKind, ct);

        var counterKey = $"{counterKind}:{_store.StoreId}:{_store.DeviceId}";
        var filter = Builders<BsonDocument>.Filter.Eq("_id", counterKey);
        var update = Builders<BsonDocument>.Update.Inc("seq", 1);
        var options = new FindOneAndUpdateOptions<BsonDocument>
        {
            IsUpsert = true,
            ReturnDocument = ReturnDocument.After,
        };

        var doc = await _counters.FindOneAndUpdateAsync(filter, update, options, ct);
        var seq = doc["seq"].AsInt32;
        var date = DateTime.Now.ToString("yyyyMMdd");
        var pos = _store.PosCounter;
        var storeSuffix = StoreCodeSuffix.FormatLast3(_store.StoreId);
        return $"{prefix}{date}-{storeSuffix}-{pos}-{seq:D4}";
    }
}
