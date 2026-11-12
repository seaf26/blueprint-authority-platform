<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\DTOs\IssuedTenderPenaltyRulesProvenance;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use Illuminate\Support\Facades\DB;

final class EloquentIssuedTenderDocumentsRepository implements IssuedTenderDocumentsRepository
{
    public function contextForCompany(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_packages as package')
            ->join('tender_registrations as registration', 'registration.tender_package_id', '=', 'package.id')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)->where('registration.company_id', $companyId)
            ->orderByDesc('registration.created_at')
            ->first([
                'package.id as tender_id', 'package.project_id', 'package.owner_company_id', 'package.package_number',
                'package.state as package_state', 'package.business_version as package_business_version', 'package.record_version as package_record_version', 'package.issued_at',
                'registration.id as registration_id', 'registration.state as registration_state',
                'registration.business_version as registration_business_version', 'configuration.required_evidence_kinds',
                'configuration.required_evidence_formats',
            ]);
        if ($row === null) {
            return null;
        }

        $attempt = DB::table('tender_prequalification_attempts as attempt')
            ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('attempt.tender_package_id', $tenderId)->where('attempt.registration_id', $row->registration_id)
            ->whereNotExists(static fn ($query) => $query->selectRaw('1')->from('tender_prequalification_attempts as newer')
                ->whereColumn('newer.registration_id', 'attempt.registration_id')->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number'))
            ->orderByDesc('attempt.attempt_number')
            ->first(['attempt.id as attempt_id', 'attempt.status as attempt_status', 'attempt.package_business_version as attempt_package_version',
                'attempt.registration_business_version as attempt_registration_version', 'attempt.evidence_pins',
                'decision.decision as qualification_decision', 'decision.evidence_refs as decision_evidence_refs']);

        return (array) $row + ['qualification' => $attempt === null ? null : (array) $attempt];
    }

    public function issuedVersions(string $tenderId): array
    {
        return DB::table('tender_package_file_versions as pin')
            ->join('controlled_file_versions as file', 'file.file_version_id', '=', 'pin.file_version_id')
            ->where('pin.tender_package_id', $tenderId)
            ->orderBy('pin.kind')->orderBy('pin.file_version_id')
            ->get(['pin.kind', 'pin.file_version_id', 'pin.source_ref', 'file.lifecycle', 'file.replaces_file_version_id'])
            ->map(static fn (object $row): array => (array) $row)->all();
    }

    public function findIssuedPenaltyRules(string $tenderPackageId): ?IssuedTenderPenaltyRulesProvenance
    {
        $rows = DB::table('tender_packages as package')
            ->join('tender_package_file_versions as pin', 'pin.tender_package_id', '=', 'package.id')
            ->join('controlled_file_versions as file', 'file.file_version_id', '=', 'pin.file_version_id')
            ->where('package.id', $tenderPackageId)
            ->where('package.state', 'published')
            ->whereNotNull('package.issued_at')
            ->where('pin.kind', 'penaltyRules')
            ->get([
                'package.id as tender_package_id', 'package.project_id', 'package.business_version as package_business_version',
                'pin.source_ref', 'file.project_id as file_project_id', 'file.file_version_id', 'file.file_id', 'file.object_version_id', 'file.checksum_sha256',
                'file.owning_record_type', 'file.owning_record_id', 'file.owning_business_version',
                'file.lifecycle', 'file.replaces_file_version_id',
            ]);
        if ($rows->count() !== 1) {
            return null;
        }
        $row = $rows->first();
        if ($row === null || $row->lifecycle !== 'original' || $row->replaces_file_version_id !== null
            || ! is_string($row->project_id) || $row->project_id === '' || $row->file_project_id !== $row->project_id
            || ! is_string($row->file_version_id) || $row->file_version_id === ''
            || ! is_string($row->file_id) || $row->file_id === '' || ! is_string($row->object_version_id) || $row->object_version_id === ''
            || ! is_string($row->checksum_sha256) || preg_match('/^[a-f0-9]{64}$/D', $row->checksum_sha256) !== 1
            || ! is_string($row->owning_record_type) || $row->owning_record_type === '' || ! is_string($row->owning_record_id) || $row->owning_record_id === ''
            || (int) $row->owning_business_version < 1 || (int) $row->package_business_version < 1
            || ! $this->matchesOriginalOwner($row->source_ref, $row)) {
            return null;
        }

        return new IssuedTenderPenaltyRulesProvenance(
            $row->project_id, $row->tender_package_id, (int) $row->package_business_version,
            $row->file_version_id, $row->file_id, $row->object_version_id, $row->checksum_sha256,
            $row->owning_record_type, $row->owning_record_id, (int) $row->owning_business_version,
            $row->lifecycle, $row->replaces_file_version_id,
        );
    }

    private function matchesOriginalOwner(mixed $encoded, object $row): bool
    {
        try {
            $source = is_string($encoded) ? json_decode($encoded, true, 512, JSON_THROW_ON_ERROR) : $encoded;
        } catch (\JsonException) {
            return false;
        }

        return is_array($source)
            && ($source['recordType'] ?? null) === $row->owning_record_type
            && ($source['recordId'] ?? null) === $row->owning_record_id
            && ($source['businessVersion'] ?? null) === (int) $row->owning_business_version;
    }

    public function designFreezes(string $tenderId): array
    {
        return DB::table('tender_package_design_freezes')->where('tender_package_id', $tenderId)
            ->orderBy('discipline')->get(['discipline', 'design_package_id', 'design_business_version', 'included_revisions'])
            ->map(static fn (object $row): array => (array) $row)->all();
    }

    public function attemptEvidence(string $attemptId): array
    {
        return DB::table('tender_prequalification_attempt_evidence as evidence')
            ->join('controlled_file_versions as file', 'file.file_version_id', '=', 'evidence.file_version_id')
            ->where('evidence.attempt_id', $attemptId)
            ->orderBy('evidence.evidence_kind')
            ->get(['evidence.evidence_kind', 'evidence.file_version_id', 'evidence.evidence_ref', 'file.filename', 'file.media_type',
                'file.project_id', 'file.scope_company_id', 'file.scope_tender_id', 'file.owning_record_type', 'file.owning_record_id',
                'file.owning_business_version', 'file.evidence_kind as file_evidence_kind', 'file.expires_at', 'file.lifecycle', 'file.replaces_file_version_id'])
            ->map(static fn (object $row): array => (array) $row)->all();
    }

    public function revisionCode(string $projectId, string $revisionId): ?string
    {
        $code = DB::table('design_drawing_revisions')->where('project_id', $projectId)->where('id', $revisionId)->value('revision_code');

        return is_string($code) && $code !== '' ? $code : null;
    }
}
