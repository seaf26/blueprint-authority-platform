<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignViewerDerivativeRepository;
use Illuminate\Support\Facades\DB;

final class EloquentDesignViewerDerivativeRepository implements DesignViewerDerivativeRepository
{
    private const TABLE = 'design_revision_viewer_derivatives';

    public function findById(string $id): ?object
    {
        return DB::table(self::TABLE)->where('id', $id)->first();
    }

    public function findForFile(string $fileVersionId, string $checksumSha256): ?object
    {
        return DB::table(self::TABLE)
            ->where('file_version_id', $fileVersionId)
            ->where('checksum_sha256', $checksumSha256)
            ->first();
    }

    public function createPending(array $row): bool
    {
        $now = now();

        return DB::table(self::TABLE)->insertOrIgnore($row + [
            'status' => 'pending',
            'created_at' => $now,
            'updated_at' => $now,
        ]) === 1;
    }

    public function resetFailedToPending(string $id): bool
    {
        return DB::table(self::TABLE)
            ->where('id', $id)
            ->where('status', 'failed')
            ->update(['status' => 'pending', 'failure_code' => null, 'autodesk_urn' => null, 'updated_at' => now()]) === 1;
    }

    public function markTranslating(string $id, string $autodeskUrn): void
    {
        DB::table(self::TABLE)->where('id', $id)->update([
            'status' => 'translating',
            'autodesk_urn' => $autodeskUrn,
            'failure_code' => null,
            'updated_at' => now(),
        ]);
    }

    public function markReady(string $id): void
    {
        DB::table(self::TABLE)->where('id', $id)->where('status', 'translating')->update([
            'status' => 'ready',
            'updated_at' => now(),
        ]);
    }

    public function markFailed(string $id, string $failureCode): void
    {
        DB::table(self::TABLE)->where('id', $id)->whereIn('status', ['pending', 'translating'])->update([
            'status' => 'failed',
            'failure_code' => mb_substr($failureCode, 0, 64),
            'updated_at' => now(),
        ]);
    }
}
