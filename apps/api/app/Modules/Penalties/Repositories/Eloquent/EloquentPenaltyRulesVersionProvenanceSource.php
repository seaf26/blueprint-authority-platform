<?php

namespace App\Modules\Penalties\Repositories\Eloquent;

use App\Modules\Penalties\DTOs\PenaltyRulesVersionProvenance;
use App\Modules\Penalties\Repositories\Contracts\PenaltyRulesVersionProvenanceSource;
use Illuminate\Support\Facades\DB;

final class EloquentPenaltyRulesVersionProvenanceSource implements PenaltyRulesVersionProvenanceSource
{
    public function findExactForTenderPackage(string $tenderPackageId): ?PenaltyRulesVersionProvenance
    {
        if ($tenderPackageId === '') {
            return null;
        }

        $rows = DB::table('penalty_rule_version_provenance_sources')
            ->where('tender_package_id', $tenderPackageId)
            ->get([
                'project_id', 'tender_package_id', 'package_business_version',
                'rules_record_type', 'rules_record_id', 'rules_business_version',
                'issued_file_version_id', 'issued_file_id', 'issued_object_version_id', 'issued_checksum_sha256',
                'owning_record_type', 'owning_record_id', 'owning_business_version',
            ]);
        if ($rows->count() !== 1) {
            return null;
        }

        $row = $rows->first();
        if ($row === null) {
            return null;
        }

        $packageBusinessVersion = $this->positiveInteger($row->package_business_version);
        $rulesBusinessVersion = $this->positiveInteger($row->rules_business_version);
        $owningBusinessVersion = $this->positiveInteger($row->owning_business_version);
        if ($packageBusinessVersion === null || $rulesBusinessVersion === null || $owningBusinessVersion === null) {
            return null;
        }

        $source = new PenaltyRulesVersionProvenance(
            (string) $row->project_id,
            (string) $row->tender_package_id,
            $packageBusinessVersion,
            (string) $row->rules_record_type,
            (string) $row->rules_record_id,
            $rulesBusinessVersion,
            (string) $row->issued_file_version_id,
            (string) $row->issued_file_id,
            (string) $row->issued_object_version_id,
            (string) $row->issued_checksum_sha256,
            (string) $row->owning_record_type,
            (string) $row->owning_record_id,
            $owningBusinessVersion,
        );

        return $source->isWellFormed() ? $source : null;
    }

    private function positiveInteger(mixed $value): ?int
    {
        $integer = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        return $integer === false ? null : $integer;
    }
}
