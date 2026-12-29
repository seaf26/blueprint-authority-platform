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
use Symfony\Component\HttpFoundation\StreamedResponse;

/** A contractor's machine list and papers, and the shared papers the Resident Engineer sees (spec 367). */
final class EquipmentController extends Controller
{
    use AnswersEquipmentRequests;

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
}
