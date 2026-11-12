<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignProjectTransmittalReviewSlaRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentDesignProjectTransmittalReviewSlaRepository implements DesignProjectTransmittalReviewSlaRepository
{
    public function findCommand(string $commandId): ?array
    {
        $row = DB::table('design_project_transmittal_review_sla_commands')->where('command_id', $commandId)->first();

        return $row === null ? null : [
            'fingerprint' => $row->command_fingerprint,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function findForProjectForUpdate(string $projectId): ?array
    {
        $row = DB::table('design_project_transmittal_review_slas')->where('project_id', $projectId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function create(array $attributes): array
    {
        DB::table('design_project_transmittal_review_slas')->insert(array_merge($attributes, [
            'created_at' => now(),
            'updated_at' => now(),
        ]));

        return (array) DB::table('design_project_transmittal_review_slas')->where('project_id', $attributes['project_id'])->first();
    }

    public function update(string $projectId, array $attributes): array
    {
        DB::table('design_project_transmittal_review_slas')->where('project_id', $projectId)->update(array_merge($attributes, [
            'updated_at' => now(),
        ]));

        return (array) DB::table('design_project_transmittal_review_slas')->where('project_id', $projectId)->first();
    }

    public function saveCommand(array $command): void
    {
        DB::table('design_project_transmittal_review_sla_commands')->insert(array_merge($command, [
            'created_at' => now(),
        ]));
    }
}
