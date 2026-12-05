<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignSiteNoteRepository;
use Illuminate\Support\Facades\DB;

final class EloquentDesignSiteNoteRepository implements DesignSiteNoteRepository
{
    private const TABLE = 'design_revision_site_notes';

    public function listForRevision(string $projectId, string $revisionId): array
    {
        return DB::table(self::TABLE)
            ->where('project_id', $projectId)
            ->where('revision_id', $revisionId)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function find(string $projectId, string $revisionId, string $noteId): ?object
    {
        return DB::table(self::TABLE)
            ->where('project_id', $projectId)
            ->where('revision_id', $revisionId)
            ->where('id', $noteId)
            ->first();
    }

    public function findByCommand(string $projectId, string $commandId): ?object
    {
        return DB::table(self::TABLE)->where('project_id', $projectId)->where('command_id', $commandId)->first();
    }

    public function insert(array $row): void
    {
        $now = now();
        DB::table(self::TABLE)->insert($row + ['status' => 'active', 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now]);
    }

    public function withdraw(string $noteId, string $accountId, string $reason): bool
    {
        $now = now();

        return DB::table(self::TABLE)
            ->where('id', $noteId)
            ->where('status', 'active')
            ->update([
                'status' => 'withdrawn',
                'withdrawn_by_customer_account_id' => $accountId,
                'withdrawn_at' => $now,
                'withdraw_reason' => $reason,
                'record_version' => DB::raw('record_version + 1'),
                'updated_at' => $now,
            ]) === 1;
    }
}
