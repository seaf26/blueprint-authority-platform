<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\ApprovedContractFieldDocumentReader;
use App\Modules\Site\DTOs\ApprovedContractFieldDocument;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Markups on a contract's current field drawing (spec 348; owner decisions 9 Dec 2026).
 *
 * Anyone who may read the field drawing may draw. A draft is seen by the drawer's company only and changed, shared or
 * discarded only by its author. Sharing freezes it and shows it to every contract party; a shared markup is never
 * changed or deleted, only replaced (once) by a newer markup from the same company that names it. Every step is audited.
 * Markups never change the drawing file.
 */
final readonly class FieldDrawingMarkups
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedContractFieldDocumentReader $fieldDocuments,
        private SiteRfiSubmissionOptions $rfiOptions,
        private SiteContractorDrawingRepository $drawings,
    ) {}

    /** @return list<array<string, mixed>>|null Null conceals an unreadable contract or drawing. */
    public function list(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return null;
        }
        $account = $context['account'];
        $replacedBy = DB::table('field_drawing_markups')
            ->where('contract_id', $contractId)->where('shop_drawing_id', $shopDrawingId)->whereNotNull('replaces_markup_id')
            ->where('state', 'shared')
            ->pluck('id', 'replaces_markup_id');

        return DB::table('field_drawing_markups')
            ->where('contract_id', $contractId)
            ->where('shop_drawing_id', $shopDrawingId)
            ->where(fn ($query) => $query->where('state', 'shared')->orWhere('company_id', $account->company_id))
            ->orderBy('created_at')->orderBy('id')
            ->get()
            ->map(fn (object $row): array => $this->present($row, $account, $replacedBy[$row->id] ?? null))
            ->values()->all();
    }

    /**
     * @param  array{markupId: string, fileVersionId: string, page: int, shapes: mixed, replacesMarkupId?: ?string}  $input
     * @return array{status: 'created'|'replayed'|'not-found'|'invalid'|'conflict', markup?: array<string, mixed>}
     */
    public function create(User $user, string $contractId, string $shopDrawingId, array $input): array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        ['account' => $account, 'contract' => $contract, 'document' => $document] = $context;
        $shapes = FieldDrawingMarkupShapes::normalize($input['shapes']);
        // Markups are drawn on the current file only; older revisions are read in the compare view.
        if ($shapes === null || $input['fileVersionId'] !== $document->fileVersionId) {
            return ['status' => 'invalid'];
        }
        $replaces = $input['replacesMarkupId'] ?? null;
        $hash = $this->hash($input['fileVersionId'], $input['page'], $shapes, $replaces);

        $existing = DB::table('field_drawing_markups')->where('id', $input['markupId'])->first();
        if ($existing !== null) {
            return $existing->author_customer_account_id === $account->id && $existing->contract_id === $contractId
                && $existing->shop_drawing_id === $shopDrawingId && (int) $existing->record_version === 1 && $existing->content_hash === $hash
                ? ['status' => 'replayed', 'markup' => $this->present($existing, $account, null)]
                : ['status' => 'conflict'];
        }
        if ($replaces !== null) {
            $old = DB::table('field_drawing_markups')->where('id', $replaces)->first();
            if ($old === null || $old->contract_id !== $contractId || $old->shop_drawing_id !== $shopDrawingId
                || $old->state !== 'shared' || $old->company_id !== $account->company_id) {
                return ['status' => 'invalid'];
            }
            if (DB::table('field_drawing_markups')->where('replaces_markup_id', $replaces)->exists()) {
                return ['status' => 'conflict'];
            }
        }

        $at = now();
        try {
            DB::transaction(function () use ($input, $contract, $document, $account, $shapes, $replaces, $hash, $at): void {
                DB::table('field_drawing_markups')->insert([
                    'id' => $input['markupId'],
                    'project_id' => $contract->projectId,
                    'contract_id' => $contract->id,
                    'shop_drawing_id' => $document->shopDrawingId,
                    'file_version_id' => $document->fileVersionId,
                    'page' => $input['page'],
                    'company_id' => $account->company_id,
                    'author_customer_account_id' => $account->id,
                    'state' => 'draft',
                    'shapes' => json_encode($shapes, JSON_THROW_ON_ERROR),
                    'replaces_markup_id' => $replaces,
                    'record_version' => 1,
                    'content_hash' => $hash,
                    'created_at' => $at,
                    'updated_at' => $at,
                    'shared_at' => null,
                ]);
                $this->audit('site.drawing.markup.create', $account, $contract, $document, $input['markupId'], $at, ['page' => $input['page'], 'replacesMarkupId' => $replaces, 'shapeCount' => count($shapes)]);
            });
        } catch (UniqueConstraintViolationException) {
            return ['status' => 'conflict'];
        }

        return ['status' => 'created', 'markup' => $this->present(DB::table('field_drawing_markups')->where('id', $input['markupId'])->first(), $account, null)];
    }

    /** @return array{status: 'updated'|'not-found'|'invalid'|'conflict', markup?: array<string, mixed>} */
    public function update(User $user, string $contractId, string $shopDrawingId, string $markupId, int $recordVersion, mixed $shapes): array
    {
        $own = $this->ownDraft($user, $contractId, $shopDrawingId, $markupId);
        if (! is_array($own)) {
            return ['status' => $own];
        }
        ['account' => $account, 'contract' => $contract, 'document' => $document, 'row' => $row] = $own;
        $clean = FieldDrawingMarkupShapes::normalize($shapes);
        if ($clean === null) {
            return ['status' => 'invalid'];
        }
        $at = now();
        $changed = DB::transaction(function () use ($row, $recordVersion, $clean, $account, $contract, $document, $at): bool {
            $count = DB::table('field_drawing_markups')
                ->where('id', $row->id)->where('state', 'draft')->where('record_version', $recordVersion)
                ->update([
                    'shapes' => json_encode($clean, JSON_THROW_ON_ERROR),
                    'record_version' => $recordVersion + 1,
                    'content_hash' => $this->hash($row->file_version_id, (int) $row->page, $clean, $row->replaces_markup_id),
                    'updated_at' => $at,
                ]);
            if ($count === 1) {
                $this->audit('site.drawing.markup.update', $account, $contract, $document, $row->id, $at, ['recordVersion' => $recordVersion + 1, 'shapeCount' => count($clean)]);
            }

            return $count === 1;
        });
        if (! $changed) {
            return ['status' => 'conflict'];
        }

        return ['status' => 'updated', 'markup' => $this->present(DB::table('field_drawing_markups')->where('id', $row->id)->first(), $account, null)];
    }

    /** @return array{status: 'shared'|'replayed'|'not-found'|'conflict', markup?: array<string, mixed>} */
    public function share(User $user, string $contractId, string $shopDrawingId, string $markupId, int $recordVersion): array
    {
        $own = $this->ownDraft($user, $contractId, $shopDrawingId, $markupId, allowShared: true);
        if (! is_array($own)) {
            return ['status' => $own];
        }
        ['account' => $account, 'contract' => $contract, 'document' => $document, 'row' => $row] = $own;
        if ($row->state === 'shared') {
            return (int) $row->record_version === $recordVersion + 1
                ? ['status' => 'replayed', 'markup' => $this->present($row, $account, null)]
                : ['status' => 'conflict'];
        }
        $at = now();
        $changed = DB::transaction(function () use ($row, $recordVersion, $account, $contract, $document, $at): bool {
            $count = DB::table('field_drawing_markups')
                ->where('id', $row->id)->where('state', 'draft')->where('record_version', $recordVersion)
                ->update(['state' => 'shared', 'record_version' => $recordVersion + 1, 'shared_at' => $at, 'updated_at' => $at]);
            if ($count === 1) {
                $this->audit('site.drawing.markup.share', $account, $contract, $document, $row->id, $at, ['replacesMarkupId' => $row->replaces_markup_id]);
            }

            return $count === 1;
        });
        if (! $changed) {
            return ['status' => 'conflict'];
        }

        return ['status' => 'shared', 'markup' => $this->present(DB::table('field_drawing_markups')->where('id', $row->id)->first(), $account, null)];
    }

    /** A draft nobody else has seen may be thrown away by its author; the audit keeps that it existed. */
    public function discard(User $user, string $contractId, string $shopDrawingId, string $markupId, int $recordVersion): string
    {
        $own = $this->ownDraft($user, $contractId, $shopDrawingId, $markupId);
        if (! is_array($own)) {
            return $own;
        }
        ['account' => $account, 'contract' => $contract, 'document' => $document, 'row' => $row] = $own;
        $at = now();

        return DB::transaction(function () use ($row, $recordVersion, $account, $contract, $document, $at): string {
            $count = DB::table('field_drawing_markups')->where('id', $row->id)->where('state', 'draft')->where('record_version', $recordVersion)->delete();
            if ($count !== 1) {
                return 'conflict';
            }
            $this->audit('site.drawing.markup.discard', $account, $contract, $document, $row->id, $at, ['recordVersion' => $recordVersion]);

            return 'discarded';
        });
    }

    /** @return array{account: CustomerAccount, contract: SiteContractSnapshot, document: ApprovedContractFieldDocument, row: object}|'not-found' */
    private function ownDraft(User $user, string $contractId, string $shopDrawingId, string $markupId, bool $allowShared = false): array|string
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        $row = DB::table('field_drawing_markups')->where('id', $markupId)->where('contract_id', $contractId)->where('shop_drawing_id', $shopDrawingId)->first();
        // Another person's markup (even in the same company) answers like an unknown one.
        if ($context === null || $row === null || $row->author_customer_account_id !== $context['account']->id
            || ($row->state !== 'draft' && ! $allowShared)) {
            return 'not-found';
        }

        return $context + ['row' => $row];
    }

    /**
     * Spec 348 phase 5: whether a pin on this drawing may start an NCR or an RFI for the caller. The answers use the same
     * rules as raising them: an NCR needs the caller's company to hold an Execution appointment and the caller the
     * site.ncr.raise grant for the drawing's discipline (after the completed handover); an RFI needs this drawing among
     * the caller's RFI sources. The forms still check everything again when sent.
     *
     * @return array{ncr: bool, rfi: bool, discipline: string}|null
     */
    public function raiseOptions(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return null;
        }
        ['account' => $account, 'contract' => $contract] = $context;

        // The shop drawing's own discipline (Structural, Mechanical, ...), the one NCRs are raised under.
        $discipline = null;
        foreach ($this->drawings->approvedForFieldForContract($contract->id, $contract->businessVersion) as $drawing) {
            if ($drawing->id === $shopDrawingId) {
                $discipline = (string) $drawing->discipline;
                break;
            }
        }
        if ($discipline === null) {
            return null;
        }

        $ncr = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.ncr.raise',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                ['execution-resident-engineer'],
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'open',
            ));

        $rfi = false;
        $options = $this->rfiOptions->list($user, $contract->id);
        if (($options['status'] ?? null) === 'ready') {
            foreach ($options['items'] ?? [] as $item) {
                if (($item['id'] ?? null) === $shopDrawingId) {
                    $rfi = true;
                    break;
                }
            }
        }

        return ['ncr' => $ncr, 'rfi' => $rfi, 'discipline' => $discipline];
    }

    /**
     * The caller's access to this field drawing (same check as the markups), for the compare sources.
     *
     * @return array{account: CustomerAccount, contract: SiteContractSnapshot, document: ApprovedContractFieldDocument}|null
     */
    public function readable(User $user, string $contractId, string $shopDrawingId): ?array
    {
        return $this->context($user, $contractId, $shopDrawingId);
    }

    /** @return array{account: CustomerAccount, contract: SiteContractSnapshot, document: ApprovedContractFieldDocument}|null */
    private function context(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
            return null;
        }

        // Same read access as the field drawing file (SiteFieldDrawingNotes): a contract party, or a Consultant with an
        // Execution appointment.
        $party = in_array($account->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);
        $companyTypes = $account->company?->company_types;
        if ((! $party && (! is_array($companyTypes) || ! in_array('Consultant', $companyTypes, true)))
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'contract.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                $party ? AppointmentRequirement::None : AppointmentRequirement::Execution,
                now(),
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
            return null;
        }

        foreach ($this->fieldDocuments->currentForContract($contract->id, $contract->businessVersion) as $document) {
            if ($document->shopDrawingId === $shopDrawingId) {
                return ['account' => $account, 'contract' => $contract, 'document' => $document];
            }
        }

        return null;
    }

    /** @return array<string, mixed> */
    private function present(object $row, CustomerAccount $viewer, ?string $replacedBy): array
    {
        return [
            'markupId' => (string) $row->id,
            'fileVersionId' => (string) $row->file_version_id,
            'page' => (int) $row->page,
            'state' => (string) $row->state,
            'mine' => $row->author_customer_account_id === $viewer->id,
            'ownCompany' => $row->company_id === $viewer->company_id,
            'shapes' => json_decode((string) $row->shapes, true, 32, JSON_THROW_ON_ERROR),
            'replacesMarkupId' => $row->replaces_markup_id,
            'replacedByMarkupId' => $replacedBy,
            'recordVersion' => (int) $row->record_version,
            'createdAt' => Carbon::parse($row->created_at)->utc()->toIso8601ZuluString(),
            'sharedAt' => $row->shared_at === null ? null : Carbon::parse($row->shared_at)->utc()->toIso8601ZuluString(),
        ];
    }

    /** @param list<array<string, mixed>> $shapes */
    private function hash(string $fileVersionId, int $page, array $shapes, ?string $replaces): string
    {
        return hash('sha256', json_encode([$fileVersionId, $page, $shapes, $replaces], JSON_THROW_ON_ERROR));
    }

    /** @param array<string, mixed> $metadata */
    private function audit(string $action, CustomerAccount $account, SiteContractSnapshot $contract, ApprovedContractFieldDocument $document, string $markupId, Carbon $at, array $metadata): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $contract->projectId,
            'record_id' => $markupId,
            'metadata' => json_encode(['contractId' => $contract->id, 'shopDrawingId' => $document->shopDrawingId, 'fileVersionId' => $document->fileVersionId] + $metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
    }
}
