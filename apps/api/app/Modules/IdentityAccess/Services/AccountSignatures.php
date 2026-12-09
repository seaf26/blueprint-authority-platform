<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * A person's own signature image for printed site forms (owner request 2026-12-09). Each active account keeps one;
 * only that person saves or removes it. It must be a PNG with a transparent background (the browser removes a photo's
 * background and the person reviews it before accepting). Printed forms show it on the line of whoever did that step.
 */
final class AccountSignatures
{
    public const MAX_BYTES = 262144;

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:'available',signature:array<string,mixed>}|array{status:'not-found'} */
    public function readOwn(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);

        return $account === null ? ['status' => 'not-found'] : ['status' => 'available', 'signature' => $this->present((string) $account->id)];
    }

    /** @return array{status:'saved',signature:array<string,mixed>}|array{status:'not-found'|'conflict'|'invalid'} */
    public function save(User $user, string $bytes, int $expectedVersion): array
    {
        $size = self::transparentPngSize($bytes);
        if ($size === null) {
            return ['status' => 'invalid'];
        }

        return $this->write($user, $expectedVersion, ['image_base64' => base64_encode($bytes), 'width' => $size[0], 'height' => $size[1]]);
    }

    /** @return array{status:'saved',signature:array<string,mixed>}|array{status:'not-found'|'conflict'} */
    public function remove(User $user, int $expectedVersion): array
    {
        /** @var array{status:'saved',signature:array<string,mixed>}|array{status:'not-found'|'conflict'} */
        return $this->write($user, $expectedVersion, ['image_base64' => null, 'width' => null, 'height' => null]);
    }

    /**
     * Signature images of several people, for printing forms they took part in.
     *
     * @param  list<string>  $accountIds
     * @return array<string,string> account id => data URL (people without one are left out)
     */
    public function imagesFor(array $accountIds): array
    {
        $ids = array_values(array_unique(array_filter($accountIds, static fn (string $id): bool => $id !== '')));
        if ($ids === []) {
            return [];
        }
        $images = [];
        foreach (DB::table('account_signatures')->whereIn('customer_account_id', $ids)->whereNotNull('image_base64')->get(['customer_account_id', 'image_base64']) as $row) {
            $images[(string) $row->customer_account_id] = 'data:image/png;base64,'.$row->image_base64;
        }

        return $images;
    }

    /**
     * Width and height of a PNG with a transparent background (RGBA, grey+alpha, or palette with a tRNS chunk, and a
     * see-through border) within sensible signature sizes; null for anything else.
     *
     * @return array{0:int,1:int}|null
     */
    public static function transparentPngSize(string $bytes): ?array
    {
        if ($bytes === '' || strlen($bytes) > self::MAX_BYTES || ! str_starts_with($bytes, "\x89PNG\r\n\x1a\n") || substr($bytes, 12, 4) !== 'IHDR') {
            return null;
        }
        $info = @getimagesizefromstring($bytes);
        if (! is_array($info) || $info[2] !== IMAGETYPE_PNG || $info[0] < 40 || $info[1] < 16 || $info[0] > 2000 || $info[1] > 1000) {
            return null;
        }
        $colourType = ord($bytes[25]);
        $hasAlpha = $colourType === 6 || $colourType === 4 || ($colourType === 3 && str_contains($bytes, 'tRNS'));

        return $hasAlpha && self::edgesAreClear($bytes) ? [(int) $info[0], (int) $info[1]] : null;
    }

    /** Most of the border must be see-through, so a photo with its paper background left on is refused. */
    private static function edgesAreClear(string $bytes): bool
    {
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            return false;
        }
        $width = imagesx($image);
        $height = imagesy($image);
        $edge = 0;
        $clear = 0;
        $check = static function (int $x, int $y) use ($image, &$edge, &$clear): void {
            $edge++;
            if ((imagecolorat($image, $x, $y) >> 24 & 0x7F) >= 120) {
                $clear++;
            }
        };
        for ($x = 0; $x < $width; $x += max(1, intdiv($width, 200))) {
            $check($x, 0);
            $check($x, $height - 1);
        }
        for ($y = 0; $y < $height; $y += max(1, intdiv($height, 100))) {
            $check(0, $y);
            $check($width - 1, $y);
        }

        return $edge > 0 && $clear / $edge >= 0.85;
    }

    /**
     * @param  array<string,mixed>  $columns
     * @return array{status:'saved',signature:array<string,mixed>}|array{status:'not-found'|'conflict'}
     */
    private function write(User $user, int $expectedVersion, array $columns): array
    {
        return DB::transaction(function () use ($user, $expectedVersion, $columns): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null) {
                return ['status' => 'not-found'];
            }
            $id = (string) $account->id;
            $row = DB::table('account_signatures')->where('customer_account_id', $id)->lockForUpdate()->first();
            $current = $row === null ? 0 : (int) $row->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = $columns + ['record_version' => $current + 1, 'updated_at' => $now];
            if ($row === null) {
                DB::table('account_signatures')->insert($values + ['customer_account_id' => $id, 'created_at' => $now]);
            } else {
                DB::table('account_signatures')->where('customer_account_id', $id)->update($values);
            }

            return ['status' => 'saved', 'signature' => $this->present($id)];
        });
    }

    /** @return array<string,mixed> */
    private function present(string $accountId): array
    {
        $row = DB::table('account_signatures')->where('customer_account_id', $accountId)->first();

        return [
            'image' => $row !== null && $row->image_base64 !== null ? 'data:image/png;base64,'.$row->image_base64 : null,
            'width' => $row?->width === null ? null : (int) $row->width,
            'height' => $row?->height === null ? null : (int) $row->height,
            'record_version' => $row === null ? 0 : (int) $row->record_version,
            'updated_at' => $row?->updated_at === null ? null : (string) $row->updated_at,
        ];
    }
}
