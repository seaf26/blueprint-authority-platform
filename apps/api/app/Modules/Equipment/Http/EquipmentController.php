<?php

namespace App\Modules\Equipment\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Equipment\EquipmentRegister;
use App\Modules\Equipment\EquipmentValues;
use App\Modules\Equipment\SharedEquipmentPapers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** A contractor's machine list and papers, and the shared papers the Resident Engineer sees (spec 367). */
final class EquipmentController extends Controller
{
    private const MAX_FILE_BYTES = 10 * 1024 * 1024;

    private const UPLOAD_FIELDS = ['holder_name', 'must_have', 'paper_type', 'replaces_paper_id', 'title', 'valid_until'];

    public function __construct(private readonly EquipmentRegister $register, private readonly SharedEquipmentPapers $shared) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $this->register->overview($user) : ['status' => 'inaccessible']);
    }

    public function storeMachine(Request $request): JsonResponse
    {
        return $this->command($request, 'machine', 0, fn (User $user, mixed $value, int $version): array => $this->register->saveMachine($user, null, $value, $version));
    }

    public function updateMachine(Request $request, string $machineId): JsonResponse
    {
        return $this->command($request, 'machine', 1, fn (User $user, mixed $value, int $version): array => $this->register->saveMachine($user, $machineId, $value, $version));
    }

    public function storePaper(Request $request, string $machineId): JsonResponse
    {
        $user = $request->user();
        $file = $request->file('file');
        $fields = $request->except('file');
        $keys = array_keys($fields);
        sort($keys);
        if (! $user instanceof User || ! $file instanceof UploadedFile || ! $file->isValid() || $file->getSize() === 0
            || $file->getSize() > self::MAX_FILE_BYTES || $keys !== self::UPLOAD_FIELDS || ! in_array($fields['must_have'], ['0', '1'], true)
            || ($fields['replaces_paper_id'] !== null && ! EquipmentValues::isUuid($fields['replaces_paper_id']))) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($this->register->addPaper($user, $machineId, [
            'type' => $fields['paper_type'], 'title' => $fields['title'], 'holderName' => $fields['holder_name'],
            'validUntil' => $fields['valid_until'], 'mustHave' => $fields['must_have'] === '1',
        ], $fields['replaces_paper_id'], $file));
    }

    public function updatePaper(Request $request, string $paperId): JsonResponse
    {
        return $this->command($request, 'paper', 1, fn (User $user, mixed $value, int $version): array => $this->register->changePaper($user, $paperId, $value, $version));
    }

    public function removePaper(Request $request, string $paperId): JsonResponse
    {
        return $this->command($request, null, 1, fn (User $user, mixed $value, int $version): array => $this->register->removePaper($user, $paperId, $version));
    }

    public function sharePaper(Request $request, string $paperId): JsonResponse
    {
        return $this->command($request, 'shared', 1, fn (User $user, mixed $value, int $version): array => is_bool($value)
            ? $this->register->sharePaper($user, $paperId, $value, $version)
            : ['status' => 'invalid']);
    }

    public function paperContent(Request $request, string $paperId): JsonResponse|StreamedResponse
    {
        $user = $request->user();

        return $this->file($user instanceof User ? $this->register->openPaper($user, $paperId) : ['status' => 'inaccessible']);
    }

    public function sharedIndex(Request $request, string $contractId): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->shared->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function sharedContent(Request $request, string $contractId, string $paperId): JsonResponse|StreamedResponse
    {
        $user = $request->user();

        return $this->file($user instanceof User ? $this->shared->open($user, $contractId, $paperId) : ['status' => 'inaccessible']);
    }

    /** @param  callable(User,mixed,int):array{status:string,result?:array<string,mixed>}  $action */
    private function command(Request $request, ?string $key, int $lowestVersion, callable $action): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = $key === null ? ['recordVersion'] : [$key, 'recordVersion'];
        sort($expected);
        if (! $user instanceof User || $keys !== $expected || ! is_int($input['recordVersion']) || $input['recordVersion'] < $lowestVersion) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($action($user, $key === null ? null : $input[$key], $input['recordVersion']));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409),
            'duplicate' => $this->error('DUPLICATE_CODE', 'Another machine already has this code.', 409),
            'paper-expired' => $this->error('PAPER_EXPIRED', 'A "must have" paper has ended, so this machine cannot be sent to a project.', 409),
            'limit' => $this->error('PAPER_LIMIT_REACHED', 'This machine already has the most papers it can hold.', 422),
            'invalid' => $this->error('VALIDATION_FAILED', 'Something in this form is not allowed.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the Equipment Manager changes this list.', 403),
            'unavailable' => $this->error('FILE_UNAVAILABLE', 'The file could not be opened.', 503),
            default => $this->error('EQUIPMENT_NOT_FOUND', 'Not found.', 404),
        };
    }

    /** @param  array{status:string,stream?:resource,mediaType?:string,filename?:string}  $result */
    private function file(array $result): JsonResponse|StreamedResponse
    {
        if ($result['status'] !== 'ready' || ! isset($result['stream'], $result['mediaType'], $result['filename'])) {
            return $this->respond(['status' => $result['status'] === 'unavailable' ? 'unavailable' : 'inaccessible']);
        }
        $stream = $result['stream'];
        $size = fstat($stream)['size'] ?? null;
        $extension = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$result['mediaType']] ?? 'bin';
        $ascii = Str::slug(pathinfo($result['filename'], PATHINFO_FILENAME)) ?: 'machine-paper';

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }, 200, array_filter([
            'Content-Type' => $result['mediaType'],
            'Content-Length' => $size === null ? null : (string) $size,
            'Content-Disposition' => 'inline; filename="'.$ascii.'.'.$extension.'"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
        ], static fn (?string $value): bool => $value !== null));
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503]], $status);
    }
}
