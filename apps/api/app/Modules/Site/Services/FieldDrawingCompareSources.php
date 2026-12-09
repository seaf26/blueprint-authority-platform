<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Services\DesignRevisionEvidenceFile;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Site\DTOs\ApprovedContractFieldDocument;
use App\Modules\Site\DTOs\SiteContractSnapshot;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 348 phase 6: what a field drawing can be compared with, and the file of each choice. Two kinds:
 * "earlier": earlier submissions of the same drawing number that were sent back (rejected or revise-and-resubmit),
 * only for the awarded Contractor and a Consultant (never the Owner); and "design": the current approved design
 * drawing the field drawing is based on, for every party that may open the field drawing.
 */
final readonly class FieldDrawingCompareSources
{
    private const SENT_BACK = ['rejected', 'revise-and-resubmit'];

    public function __construct(
        private FieldDrawingMarkups $markups,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
        private DesignDrawingRevisionRepository $designRevisions,
        private DesignRevisionEvidenceFile $designFiles,
    ) {}

    /** @return array{items: list<array{kind: string, id: string, label: string, revision: int|null, fileVersionId: string}>}|null */
    public function list(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $context = $this->markups->readable($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return null;
        }
        $items = [];
        foreach ($this->earlierSubmissions($context, $shopDrawingId) as $row) {
            $items[] = [
                'kind' => 'earlier',
                'id' => (string) $row->id,
                'label' => (string) $row->title,
                'revision' => (int) $row->series_revision,
                'fileVersionId' => (string) $row->file_version_id,
            ];
        }
        $design = $this->designRevision($context);
        if ($design !== null) {
            $items[] = ['kind' => 'design', 'id' => (string) $context['document']->designRevisionId, 'label' => (string) ($design->drawing_number ?? ''), 'revision' => null, 'fileVersionId' => (string) $design->file_version_id];
        }

        return ['items' => $items];
    }

    /** @return array{status: string, stream?: resource, filename?: string, expectedBytes?: int}|array{status: string} */
    public function open(User $user, string $contractId, string $shopDrawingId, string $kind, string $id): array
    {
        $context = $this->markups->readable($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        ['account' => $account, 'contract' => $contract, 'document' => $document] = $context;

        if ($kind === 'earlier') {
            $row = null;
            foreach ($this->earlierSubmissions($context, $shopDrawingId) as $candidate) {
                if ((string) $candidate->id === $id) {
                    $row = $candidate;
                    break;
                }
            }
            if ($row === null || $this->versions->findOriginalVersionForExactOwnerScope(
                (string) $row->file_version_id,
                $contract->projectId,
                $contract->awardedCompanyId,
                $contract->id,
                'shop-drawing',
                (string) $row->id,
                (int) $row->business_version,
            ) === null) {
                return ['status' => 'not-found'];
            }
            $metadata = $this->privateFiles->findOriginal((string) $row->file_version_id, $contract->projectId);
            $object = $metadata === null ? null : ['id' => $metadata['object_version_id'], 'sum' => $metadata['checksum_sha256'], 'name' => $metadata['filename']];
            $fileVersionId = (string) $row->file_version_id;
        } elseif ($kind === 'design' && $id === $document->designRevisionId) {
            $revision = $this->designRevisionRow($context);
            $metadata = $revision === null ? null : $this->designFiles->find($contract->projectId, $revision);
            $evidence = $metadata?->evidenceRef;
            $object = is_array($evidence) && is_string($evidence['objectVersionId'] ?? null) && is_string($evidence['checksumSha256'] ?? null)
                && preg_match('/^[a-f0-9]{64}$/', $evidence['checksumSha256']) === 1
                ? ['id' => $evidence['objectVersionId'], 'sum' => $evidence['checksumSha256'], 'name' => 'design-drawing.pdf']
                : null;
            $fileVersionId = (string) ($revision->file_version_id ?? '');
            if ($revision === null) {
                return ['status' => 'not-found'];
            }
        } else {
            return ['status' => 'not-found'];
        }

        $stream = $object === null ? false : $this->objects->open($object['id'], $object['sum']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $bytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($bytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'site.field-drawing.compare-source.opened',
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $contract->projectId,
            'record_id' => $shopDrawingId,
            'metadata' => json_encode(['contractId' => $contract->id, 'kind' => $kind, 'sourceId' => $id, 'fileVersionId' => $fileVersionId, 'userId' => $user->id], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);

        return ['status' => 'ready', 'stream' => $stream, 'filename' => basename(str_replace('\\', '/', (string) $object['name'])), 'expectedBytes' => $bytes];
    }

    /** @param array{account: CustomerAccount, contract: SiteContractSnapshot, document: ApprovedContractFieldDocument} $context
     * @return list<object>
     */
    private function earlierSubmissions(array $context, string $shopDrawingId): array
    {
        ['account' => $account, 'contract' => $contract] = $context;
        // The Owner never sees sent-back submissions; the Contractor and a Consultant (already appointment-checked) do.
        $contractor = $account->company_id === $contract->awardedCompanyId;
        $consultant = $account->company_id !== $contract->ownerCompanyId && in_array('Consultant', (array) ($account->company?->company_types ?? []), true);
        if (! $contractor && ! $consultant) {
            return [];
        }
        $current = DB::table('site_contractor_drawings')->where('id', $shopDrawingId)->where('contract_id', $contract->id)->first();
        if ($current === null) {
            return [];
        }

        return DB::table('site_contractor_drawings')
            ->where('contract_id', $contract->id)
            ->where('project_id', $contract->projectId)
            ->where('discipline', $current->discipline)
            ->where('drawing_number', $current->drawing_number)
            ->where('id', '!=', $shopDrawingId)
            ->whereIn('status', self::SENT_BACK)
            ->orderBy('series_revision')
            ->get(['id', 'title', 'series_revision', 'business_version', 'file_version_id'])
            ->all();
    }

    /** @param array{contract: SiteContractSnapshot, document: ApprovedContractFieldDocument} $context */
    private function designRevisionRow(array $context): ?object
    {
        ['contract' => $contract, 'document' => $document] = $context;

        return $this->designRevisions->findForDrawing($contract->projectId, $document->designDrawingId, $document->designRevisionId);
    }

    /** @param array{contract: SiteContractSnapshot, document: ApprovedContractFieldDocument} $context */
    private function designRevision(array $context): ?object
    {
        $revision = $this->designRevisionRow($context);

        return $revision !== null && is_string($revision->file_version_id ?? null) && $revision->file_version_id !== '' ? $revision : null;
    }
}
