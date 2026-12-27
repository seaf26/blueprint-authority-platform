<?php

namespace App\Modules\Contracts\Repositories\Eloquent;

use App\Modules\Contracts\Repositories\Contracts\ContractCompletionRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentContractCompletionRepository implements ContractCompletionRepository
{
    public function contract(string $contractId): ?array
    {
        return $this->row(DB::table('contracts')->where('id', $contractId)->first());
    }

    public function contractForUpdate(string $contractId): ?array
    {
        return $this->row(DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first());
    }

    public function configuration(string $contractId): ?array
    {
        return $this->row(DB::table('contract_completion_configurations')->where('contract_id', $contractId)->first());
    }

    public function configurationForUpdate(string $contractId): ?array
    {
        return $this->row(DB::table('contract_completion_configurations')->where('contract_id', $contractId)->lockForUpdate()->first());
    }

    /** @return array<string,mixed> */
    public function saveConfiguration(string $contractId, array $facts): array
    {
        $existing = $this->configurationForUpdate($contractId);
        $version = $existing === null ? 1 : (int) $existing['record_version'] + 1;
        DB::table('contract_completion_configurations')->updateOrInsert(['contract_id' => $contractId], [
            'defects_liability_duration_days' => $facts['defects_liability_duration_days'],
            'defect_closure_authority_role_id' => $facts['defect_closure_authority_role_id'],
            'record_version' => $version,
            'updated_by_customer_account_id' => $facts['updated_by_customer_account_id'],
            'updated_at' => $facts['updated_at'],
        ]);

        return [
            'contract_id' => $contractId,
            'defects_liability_duration_days' => $facts['defects_liability_duration_days'],
            'defect_closure_authority_role_id' => $facts['defect_closure_authority_role_id'],
            'record_version' => $version,
        ];
    }

    public function latestCertificate(string $contractId): ?array
    {
        return $this->row(DB::table('contract_completion_certificates')->where('contract_id', $contractId)->orderByDesc('certificate_version')->first());
    }

    public function certificate(string $contractId, string $certificateId, int $version): ?array
    {
        return $this->row(DB::table('contract_completion_certificates')->where('contract_id', $contractId)->where('id', $certificateId)->where('certificate_version', $version)->first());
    }

    public function certificateForUpdate(string $contractId, string $certificateId): ?array
    {
        return $this->row(DB::table('contract_completion_certificates')->where('contract_id', $contractId)->where('id', $certificateId)->lockForUpdate()->first());
    }

    public function certificateApproval(string $contractId, string $certificateId, int $version): ?array
    {
        return $this->row(DB::table('contract_completion_certificate_approvals')
            ->where('contract_id', $contractId)->where('certificate_id', $certificateId)->where('certificate_version', $version)->first());
    }

    public function createCertificate(array $facts): void
    {
        DB::table('contract_completion_certificates')->insert($facts);
    }

    public function createCertificateApproval(array $facts): void
    {
        DB::table('contract_completion_certificate_approvals')->insert($facts);
    }

    public function defectHistory(string $contractId): array
    {
        return [
            'corrections' => DB::table('contract_defect_corrections')->where('contract_id', $contractId)->orderBy('recorded_at')->get()->map(static fn (object $row): array => (array) $row)->all(),
            'decisions' => DB::table('contract_defect_closure_decisions')->where('contract_id', $contractId)->orderBy('decided_at')->get()->map(static fn (object $row): array => (array) $row)->all(),
            'defects' => DB::table('contract_defects')->where('contract_id', $contractId)->orderBy('reported_at')->get()->map(static fn (object $row): array => (array) $row)->all(),
        ];
    }

    public function completionEvidenceIsPinned(string $contractId, string $fileVersionId): bool
    {
        $certificate = $this->latestCertificate($contractId);
        if ($certificate !== null && in_array($fileVersionId, json_decode((string) $certificate['evidence_file_version_ids'], true, 512, JSON_THROW_ON_ERROR), true)) {
            return true;
        }

        $history = $this->defectHistory($contractId);
        foreach ($history['defects'] as $defect) {
            if (in_array($fileVersionId, json_decode((string) $defect['evidence_file_version_ids'], true, 512, JSON_THROW_ON_ERROR), true)) {
                return true;
            }
        }
        foreach ($history['corrections'] as $correction) {
            if (in_array($fileVersionId, json_decode((string) $correction['evidence_file_version_ids'], true, 512, JSON_THROW_ON_ERROR), true)) {
                return true;
            }
        }

        return false;
    }

    /** @param array<string, mixed> $facts */
    public function recordEvidenceDelivery(array $facts): void
    {
        DB::table('contract_completion_evidence_download_audits')->insert($facts);
    }

    public function openDefectCount(string $contractId): int
    {
        return DB::table('contract_defects')->where('contract_id', $contractId)->where('status', 'open')->count();
    }

    public function defectForUpdate(string $contractId, string $defectId): ?array
    {
        return $this->row(DB::table('contract_defects')->where('contract_id', $contractId)->where('id', $defectId)->lockForUpdate()->first());
    }

    public function evidenceIsScoped(string $contractId, array $fileVersionIds): bool
    {
        if ($fileVersionIds === []) {
            return true;
        }

        return DB::table('controlled_file_versions')->where('scope_contract_id', $contractId)
            ->whereIn('file_version_id', $fileVersionIds)->count() === count(array_unique($fileVersionIds));
    }

    public function responsiblePartyIsScoped(string $contractId, string $companyId, string $ownerCompanyId, string $awardedCompanyId): bool
    {
        return in_array($companyId, [$ownerCompanyId, $awardedCompanyId], true)
            || DB::table('execution_appointments')->where('contract_id', $contractId)->where('company_id', $companyId)->where('status', 'active')->exists();
    }

    public function createDefect(array $facts): void
    {
        DB::table('contract_defects')->insert($facts);
    }

    public function createCorrection(array $facts): void
    {
        DB::table('contract_defect_corrections')->insert($facts);
    }

    public function createClosureDecision(array $facts): void
    {
        DB::table('contract_defect_closure_decisions')->insert($facts);
    }

    public function hasCorrection(string $contractId, string $defectId): bool
    {
        return DB::table('contract_defect_corrections')->where('contract_id', $contractId)->where('defect_id', $defectId)->exists();
    }

    public function markDefectClosed(string $contractId, string $defectId): void
    {
        DB::table('contract_defects')->where('contract_id', $contractId)->where('id', $defectId)->update(['status' => 'closed']);
    }

    public function effectiveCertificateExists(string $contractId, string $certificateId, int $version): bool
    {
        $latestVersion = DB::table('contract_completion_certificates')->where('contract_id', $contractId)->max('certificate_version');
        if ((int) $latestVersion !== $version) {
            return false;
        }

        return DB::table('contract_completion_certificates')
            ->where('contract_id', $contractId)->where('id', $certificateId)->where('certificate_version', $version)->exists()
            && DB::table('contract_completion_certificate_approvals')->where('contract_id', $contractId)->where('certificate_id', $certificateId)->where('certificate_version', $version)->exists()
            && DB::table('contract_completion_configurations')->where('contract_id', $contractId)->whereNotNull('defects_liability_duration_days')->exists();
    }

    public function createCommandReceipt(array $facts): void
    {
        DB::table('contract_completion_commands')->insert($facts);
    }

    public function commandForUpdate(string $commandId): ?array
    {
        return $this->row(DB::table('contract_completion_commands')->where('command_id', $commandId)->lockForUpdate()->first());
    }

    public function createAudit(array $facts): void
    {
        DB::table('contract_completion_audits')->insert($facts);
    }

    public function createOutboxMessage(array $facts): void
    {
        DB::table('outbox_messages')->insert($facts);
    }

    /** @return array<string,mixed>|null */
    private function row(?object $row): ?array
    {
        return $row === null ? null : (array) $row;
    }
}
