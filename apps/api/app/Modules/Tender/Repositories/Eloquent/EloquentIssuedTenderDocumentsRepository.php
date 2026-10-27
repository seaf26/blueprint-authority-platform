<?php

namespace App\Modules\Tender\Repositories\Eloquent;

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
