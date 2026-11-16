<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use Illuminate\Support\Str;

/** Delivers one exact report photo after the current scoped daily-report read succeeds. */
final readonly class DownloadDailyProgressReportPhoto
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private SiteDailyReportRepository $reports,
        private ReadScopedDailyProgressReport $scopedRead,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:DailyProgressReportPhotoDelivery} */
    public function execute(User $user, string $contractId, string $reportId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $report = $this->reports->report($reportId);
        if ($account === null || $contract === null || $report === null
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $contract->id !== $report->contract_id || $contract->projectId !== $report->project_id
            || (int) $contract->businessVersion !== (int) $report->contract_business_version) {
            return ['status' => 'inaccessible'];
        }
        $read = $this->scopedRead->read($user, $contract->projectId, $contract->id, $reportId);
        $photoIds = $read['data']['content']['photoFileVersionIds'] ?? null;
        if ($read['status'] !== 'ready' || ! is_array($photoIds) || ! in_array($fileVersionId, $photoIds, true)) {
            return ['status' => 'inaccessible'];
        }
        if ($this->versions->findOriginalVersionForOwner(
            $fileVersionId,
            $contract->projectId,
            $report->author_company_id,
            'daily-report-photo',
            $reportId,
            (int) $report->business_version,
            $contract->id,
        ) === null) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->privateFiles->findOriginal($fileVersionId, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'reportId' => $reportId,
            'businessVersion' => (int) $report->business_version,
            'actorId' => $account->id,
            'companyId' => $account->company_id,
            'userId' => $user->id,
        ];
        $this->audit($context, $fileVersionId, $deliveryId, 'site.daily-report.photo.download.started');

        return ['status' => 'ready', 'delivery' => new DailyProgressReportPhotoDelivery(
            $deliveryId,
            $reportId,
            $fileVersionId,
            $metadata['filename'],
            $stream,
            $context,
        )];
    }

    public function recordCompleted(DailyProgressReportPhotoDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->fileVersionId, $delivery->deliveryId, 'site.daily-report.photo.download.completed', $bytesSent);
        }
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        $this->reports->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $context['reportId'],
            'metadata' => json_encode([
                'fileVersionId' => $fileVersionId,
                'deliveryId' => $deliveryId,
                'businessVersion' => $context['businessVersion'],
                'userId' => $context['userId'],
                'bytesSent' => $bytesSent,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
