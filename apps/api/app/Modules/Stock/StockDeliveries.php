<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\BlockerHelp\Services\WorkingHours;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\Site\Services\SiteForms;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Part 2 of spec 366: receiving a delivery. Only counted minus refused enters the store. Material that needs the
 * consultant's inspection waits on hold for the answer on the existing form MDI, on which the supplier is left empty.
 */
final readonly class StockDeliveries
{
    public const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    private const FORM = 'material-delivery-inspection';

    private const KEYS = ['id', 'materialId', 'noteNumber', 'supplier', 'noteQuantity', 'countedQuantity', 'refusedQuantity',
        'refusedReason', 'needsInspection', 'direct', 'savedOnSiteAt'];

    public function __construct(
        private StockAccess $access,
        private StockLedger $ledger,
        private StockIssues $issues,
        private SiteForms $forms,
        private WorkingHours $hours,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array<string,mixed> */
    public function receive(User $user, string $storeId, mixed $input): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $input): array {
            $store = $this->ledger->lockStore($storeId, $viewer->companyId);
            if ($store === null || ! $viewer->sees($store)) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            [$input, $written] = StockInput::without($input, 'useBy');
            $useBy = StockWarnings::date($written);
            if (! StockInput::has($input, self::KEYS) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_receipts')->where('id', $input['id'])->first();
            if ($known !== null) {
                return $known->store_id === $store->id && $known->received_by_account_id === $viewer->accountId
                    ? $this->saved($known->id, (int) $known->record_version) : ['status' => 'conflict'];
            }
            $note = StockQuantity::parse($input['noteQuantity']);
            $counted = StockQuantity::parse($input['countedQuantity']);
            $refused = StockQuantity::parse($input['refusedQuantity']);
            $texts = ['note_number' => StockInput::text($input['noteNumber'], 60), 'supplier' => StockInput::text($input['supplier'], 160),
                'refused_reason' => StockInput::text($input['refusedReason'], 300)];
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            if ($note === null || $counted === null || $refused === null || $note === 0 || $refused > $counted || in_array(false, $texts, true)
                || $savedAt === false || $useBy === false || ! is_bool($input['needsInspection']) || ! $store->is_active || ! StockInput::uuid($input['materialId'])
                || ($refused > 0) !== is_string($texts['refused_reason'])
                || ($input['needsInspection'] && $store->contract_id === null)
                || ! DB::table('stock_materials')->where('id', $input['materialId'])->where('company_id', $viewer->companyId)->where('is_active', true)->exists()) {
                return ['status' => 'invalid'];
            }
            $good = $counted - $refused;
            $direct = $input['direct'];
            $work = null;
            if ($direct !== null) {
                if ($input['needsInspection'] || $good === 0 || ! StockInput::has($direct, ['issueId', 'workItemId', 'workArea', 'reason'])
                    || ! StockInput::uuid($direct['issueId']) || DB::table('stock_issues')->where('id', $direct['issueId'])->exists()) {
                    return ['status' => 'invalid'];
                }
                $work = $this->issues->checked($store, ['materialId' => $input['materialId'], 'workItemId' => $direct['workItemId'],
                    'workArea' => $direct['workArea'], 'quantity' => $good / 1000, 'reason' => $direct['reason']], $savedAt !== null);
                if ($work['status'] !== 'ok') {
                    return $work;
                }
            }
            $now = now();
            // Nothing good on the truck: there is nothing to inspect or to put in the store.
            $state = $good === 0 ? 'refused' : ($input['needsInspection'] ? 'on-hold' : 'in-store');
            DB::table('stock_receipts')->insert($texts + [
                'id' => $input['id'], 'company_id' => $viewer->companyId, 'store_id' => $store->id, 'material_id' => $input['materialId'],
                'receipt_number' => (int) DB::table('stock_receipts')->where('store_id', $store->id)->max('receipt_number') + 1,
                'state' => $state, 'note_quantity' => StockQuantity::decimal($note), 'counted_quantity' => StockQuantity::decimal($counted),
                'refused_quantity' => StockQuantity::decimal($refused), 'needs_inspection' => $input['needsInspection'],
                'direct_issue_id' => $direct['issueId'] ?? null, 'received_by_account_id' => $viewer->accountId, 'received_at' => $now,
                'saved_on_site_at' => $savedAt, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            if ($state === 'in-store') {
                $this->ledger->move($store, $input['materialId'], 'receipt', $good, $input['id'], $viewer->accountId);
            }
            // Material that goes straight to the work never lies in the store, so its date has nothing to warn about.
            if ($useBy !== null && $good > 0 && $work === null) {
                StockWarnings::record($store, $input['materialId'], $useBy, $viewer->accountId, $input['id']);
            }
            if ($work !== null) {
                // Exactly the quantity that just came in goes out again, so this never needs to go below zero by itself.
                $this->issues->record($store, $viewer, $direct['issueId'], $work, true, $savedAt ?? ($this->ledger->balance($store, $input['materialId']) < $good ? $now : null));
            }

            return $this->saved($input['id'], 1);
        });
    }

    /**
     * The Site Engineer sends the delivery to the consultant: makes their draft of form MDI, filled in from the
     * delivery. They check it and send it on the form's own page.
     *
     * @return array<string,mixed>
     */
    public function requestInspection(User $user, string $receiptId, mixed $input): array
    {
        return $this->change($user, $receiptId, function (object $receipt, object $store, StockViewer $viewer) use ($user, $input): array {
            if (! $viewer->asks($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            if ($receipt->state !== 'on-hold') {
                return ['status' => 'wrongState'];
            }
            $form = $this->form($receipt);
            // A colleague's unsent draft can be read only by them, so it does not stop someone else from sending one.
            if ($form !== null && ($form->state !== 'draft' || $form->created_by_customer_account_id === $viewer->accountId)) {
                return ['status' => 'same', 'extra' => ['formId' => $form->id]];
            }
            if ((int) $receipt->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            $material = DB::table('stock_materials')->where('id', $receipt->material_id)->first();
            $created = $this->forms->create($user, (string) $store->contract_id, self::FORM);
            if ($created['status'] !== 'created') {
                return ['status' => $created['status'] === 'denied' ? 'denied' : 'siteNotOpen'];
            }
            $formId = (string) $created['result']['id'];
            $good = StockQuantity::stored($receipt->counted_quantity) - StockQuantity::stored($receipt->refused_quantity);
            $names = implode(' / ', array_filter([$material->name_en, $material->name_ar]));
            $saved = $this->forms->save($user, (string) $store->contract_id, $formId, [
                'description' => $names.': '.rtrim(rtrim(StockQuantity::decimal($good), '0'), '.').' '.$material->unit
                    .($receipt->note_number === null ? '' : ' (delivery note / إذن التوريد '.$receipt->note_number.')'),
                // The day on the site's own clock: just after midnight in Cairo is still the day before in UTC.
                'receivedDate' => CarbonImmutable::parse((string) $receipt->received_at, 'UTC')->setTimezone($this->hours->timezone((string) $store->project_id))->toDateString(), 'storage' => $store->name,
            ], (int) $created['result']['recordVersion']);
            if ($saved['status'] !== 'saved') {
                throw new \RuntimeException('The delivery inspection form refused the delivery details.');
            }

            return ['status' => 'ok', 'values' => ['inspection_form_id' => $formId], 'extra' => ['formId' => $formId]];
        });
    }

    /**
     * After the consultant answered: accepted material enters the store, refused material closes the delivery.
     *
     * @return array<string,mixed>
     */
    public function settle(User $user, string $receiptId, mixed $input): array
    {
        return $this->change($user, $receiptId, function (object $receipt, object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            $answer = self::answer($this->form($receipt));
            if ($receipt->state !== 'on-hold' || ! in_array($answer, ['accepted', 'refused'], true)) {
                return ['status' => $receipt->state === 'on-hold' ? 'notAnswered' : 'wrongState'];
            }
            if ((int) $receipt->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            if ($answer === 'accepted') {
                $good = StockQuantity::stored($receipt->counted_quantity) - StockQuantity::stored($receipt->refused_quantity);
                $this->ledger->move($store, $receipt->material_id, 'receipt', $good, $receipt->id, $viewer->accountId);
            }

            return ['status' => 'ok', 'values' => ['state' => $answer === 'accepted' ? 'in-store' : 'refused',
                'settled_by_account_id' => $viewer->accountId, 'settled_at' => now()]];
        });
    }

    /**
     * A delivery written down wrongly: a reversing movement takes it out again, with a reason.
     *
     * @return array<string,mixed>
     */
    public function takeBack(User $user, string $receiptId, mixed $input): array
    {
        return $this->change($user, $receiptId, function (object $receipt, object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            $reason = StockInput::has($input, ['recordVersion', 'reason']) ? StockInput::text($input['reason'], 300) : null;
            if (! is_string($reason)) {
                return ['status' => 'invalid'];
            }
            if (! in_array($receipt->state, ['on-hold', 'in-store'], true)) {
                return ['status' => 'wrongState'];
            }
            if ((int) $receipt->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            if ($receipt->state === 'in-store') {
                $good = StockQuantity::stored($receipt->counted_quantity) - StockQuantity::stored($receipt->refused_quantity);
                $issue = $receipt->direct_issue_id === null ? null : DB::table('stock_issues')->where('id', $receipt->direct_issue_id)->lockForUpdate()->first();
                if ($issue !== null && in_array($issue->state, StockIssues::GIVEN, true)) {
                    if ($issue->state === 'confirmed') {
                        return ['status' => 'wrongState'];
                    }
                    if ($this->ledger->atWork((string) $issue->contract_id, $issue->item_code, $issue->material_id) < $good) {
                        return ['status' => 'alreadyReturned'];
                    }
                    $this->ledger->move($store, $receipt->material_id, 'take-back', $good, $issue->id, $viewer->accountId, $reason);
                    DB::table('stock_issues')->where('id', $issue->id)->update(['state' => 'taken-back', 'taken_back_reason' => $reason,
                        'record_version' => (int) $issue->record_version + 1, 'updated_at' => now()]);
                }
                if (! $this->ledger->move($store, $receipt->material_id, 'take-back', -$good, $receipt->id, $viewer->accountId, $reason)) {
                    return $this->ledger->notEnough($store, $receipt->material_id);
                }
            }

            return ['status' => 'ok', 'values' => ['state' => 'taken-back', 'taken_back_reason' => $reason,
                'settled_by_account_id' => $viewer->accountId, 'settled_at' => now()]];
        });
    }

    /** @return array<string,mixed> */
    public function addPhoto(User $user, string $receiptId, UploadedFile $file): array
    {
        $type = (string) $file->getMimeType();
        $path = $file->getRealPath();
        $checksum = $path === false ? false : hash_file('sha256', $path);
        if (! in_array($type, self::PHOTO_TYPES, true) || $checksum === false) {
            return ['status' => 'invalid'];
        }
        $stored = null;
        try {
            $result = $this->change($user, $receiptId, function (object $receipt, object $store, StockViewer $viewer) use ($file, $type, $checksum, &$stored): array {
                if (! $viewer->keeps($store) || $receipt->received_by_account_id !== $viewer->accountId) {
                    return ['status' => 'denied'];
                }
                if ($receipt->photo_object_id !== null) {
                    return ['status' => $receipt->photo_checksum === $checksum ? 'same' : 'wrongState'];
                }
                $stored = $this->objects->store($file, (string) Str::uuid());

                return ['status' => 'ok', 'values' => ['photo_object_id' => $stored->objectVersionId, 'photo_checksum' => $stored->checksumSha256, 'photo_media_type' => $type]];
            });
        } catch (Throwable $error) {
            if ($stored !== null) {
                $this->objects->discardUncommitted($stored->objectVersionId);
            }
            throw $error;
        }

        return $result;
    }

    /** @return array{status:string,mediaType?:string,stream?:resource} */
    public function openPhoto(User $user, string $receiptId): array
    {
        $viewer = $this->access->viewer($user);
        $receipt = $viewer === null ? null : DB::table('stock_receipts')->where('id', $receiptId)->where('company_id', $viewer->companyId)->first();
        $store = $receipt === null ? null : DB::table('stock_stores')->where('id', $receipt->store_id)->first();
        if ($viewer === null || $store === null || ! $viewer->sees($store) || $receipt->photo_object_id === null) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open($receipt->photo_object_id, $receipt->photo_checksum);

        return is_resource($stream) ? ['status' => 'ready', 'mediaType' => $receipt->photo_media_type, 'stream' => $stream] : ['status' => 'unavailable'];
    }

    /** Where the inspection stands: not-sent, waiting, accepted or refused. */
    public static function answer(?object $form): string
    {
        if ($form === null || $form->state === 'draft') {
            return 'not-sent';
        }
        if ($form->reply === null) {
            return 'waiting';
        }

        return match (((array) json_decode((string) $form->reply, true))['decision'] ?? null) {
            'approved', 'approved-with-comments' => 'accepted',
            'not-approved' => 'refused',
            default => 'waiting',
        };
    }

    private function form(object $receipt): ?object
    {
        return $receipt->inspection_form_id === null ? null : DB::table('site_forms')->where('id', $receipt->inspection_form_id)->first();
    }

    /** @return array<string,mixed> */
    private function saved(string $id, int $version): array
    {
        return ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => $version]];
    }

    /**
     * @param  callable(object,object,StockViewer):array<string,mixed>  $decide
     * @return array<string,mixed>
     */
    private function change(User $user, string $receiptId, callable $decide): array
    {
        $viewer = $this->access->viewer($user);
        $storeId = $viewer === null ? null : DB::table('stock_receipts')->where('id', $receiptId)->where('company_id', $viewer->companyId)->value('store_id');
        if ($viewer === null || $storeId === null) {
            return ['status' => 'inaccessible'];
        }

        // A refusal after a movement was written (taking back a straight-to-work delivery) must undo that movement.
        DB::beginTransaction();
        try {
            $store = $this->ledger->lockStore((string) $storeId, $viewer->companyId);
            $receipt = DB::table('stock_receipts')->where('id', $receiptId)->lockForUpdate()->first();
            $outcome = $store === null || ! $viewer->sees($store) ? ['status' => 'inaccessible'] : $decide($receipt, $store, $viewer);
            $version = (int) $receipt->record_version;
            if ($outcome['status'] === 'ok') {
                DB::table('stock_receipts')->where('id', $receiptId)->update($outcome['values'] + ['record_version' => ++$version, 'updated_at' => now()]);
            }
            in_array($outcome['status'], ['ok', 'same'], true) ? DB::commit() : DB::rollBack();
        } catch (Throwable $error) {
            DB::rollBack();
            throw $error;
        }
        if (! in_array($outcome['status'], ['ok', 'same'], true)) {
            return $outcome;
        }
        $saved = $this->saved($receiptId, $version);
        $saved['result'] += $outcome['extra'] ?? [];

        return $saved;
    }
}
