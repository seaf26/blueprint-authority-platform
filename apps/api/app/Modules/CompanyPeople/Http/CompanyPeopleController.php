<?php

namespace App\Modules\CompanyPeople\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeople;
use App\Modules\CompanyPeople\PeopleValues;
use App\Modules\CompanyPeople\PersonCorrections;
use App\Modules\CompanyPeople\PersonPapers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\HeaderUtils;

/** HR part 1: a company's own people and their papers (spec 368). */
final class CompanyPeopleController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'linked' => ['ACCOUNT_ALREADY_LINKED', 'That sign-in already belongs to another record.', 409],
        'too-many' => ['TOO_MANY_OPEN', 'Wait for HR to answer the open requests first.', 409],
        'unavailable' => ['FILE_UNAVAILABLE', 'The file could not be read.', 503],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(
        private readonly CompanyPeople $people,
        private readonly PersonPapers $papers,
        private readonly PersonCorrections $corrections,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->people->overview($this->user($request)));
    }

    public function settings(Request $request): JsonResponse
    {
        return $this->respond($this->people->settings($this->user($request)));
    }

    public function updateSettings(Request $request): JsonResponse
    {
        return $this->command($request, 'enabled', fn (User $user, mixed $value, int $version): array => $this->people->setEnabled($user, $value, $version));
    }

    public function store(Request $request): JsonResponse
    {
        return $this->command($request, 'person', fn (User $user, mixed $value, int $version): array => $version === 0
            ? $this->people->savePerson($user, null, $value, 0) : ['status' => 'invalid']);
    }

    public function show(Request $request, string $personId): JsonResponse
    {
        return $this->respond($this->people->show($this->user($request), $personId));
    }

    public function update(Request $request, string $personId): JsonResponse
    {
        return $this->command($request, 'person', fn (User $user, mixed $value, int $version): array => $this->people->savePerson($user, $personId, $value, $version));
    }

    public function storePaper(Request $request, string $personId): JsonResponse
    {
        $file = $request->file('file');
        $fields = $request->except('file');
        if (! PeopleValues::hasExactly($fields, ['is_safety', 'kind', 'number', 'replaces_paper_id', 'title', 'valid_until'])
            || ! in_array($fields['is_safety'], ['0', '1'], true) || ($file !== null && ! $file instanceof UploadedFile)
            || ($fields['replaces_paper_id'] !== null && ! PeopleValues::isUuid($fields['replaces_paper_id']))) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($this->papers->add($this->user($request), $personId, [
            'kind' => $fields['kind'], 'title' => $fields['title'], 'number' => $fields['number'],
            'validUntil' => $fields['valid_until'], 'isSafety' => $fields['is_safety'] === '1',
        ], $fields['replaces_paper_id'], $file));
    }

    public function updatePaper(Request $request, string $paperId): JsonResponse
    {
        return $this->command($request, 'paper', fn (User $user, mixed $value, int $version): array => $this->papers->change($user, $paperId, $value, $version));
    }

    public function removePaper(Request $request, string $paperId): JsonResponse
    {
        return $this->command($request, null, fn (User $user, mixed $value, int $version): array => $this->papers->remove($user, $paperId, $version));
    }

    public function showNumber(Request $request, string $paperId): JsonResponse
    {
        return $this->respond($this->papers->showNumber($this->user($request), $paperId));
    }

    public function paperContent(Request $request, string $paperId): JsonResponse|Response
    {
        $file = $this->papers->file($this->user($request), $paperId);
        if ($file['status'] !== 'ready') {
            return $this->respond($file);
        }
        $fallback = trim((string) preg_replace('/[^A-Za-z0-9._ -]+/', '_', $file['name'])) ?: 'paper';

        return response($file['bytes'], 200, [
            'Content-Type' => $file['mediaType'], 'Content-Length' => (string) strlen($file['bytes']),
            'Content-Disposition' => HeaderUtils::makeDisposition('inline', $file['name'], $fallback),
            'Cache-Control' => 'private, no-store, max-age=0', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function askCorrection(Request $request, string $personId): JsonResponse
    {
        $input = $request->json()->all();

        return $this->respond(array_keys($input) === ['message']
            ? $this->corrections->ask($this->user($request), $personId, $input['message']) : ['status' => 'invalid']);
    }

    public function decideCorrection(Request $request, string $correctionId): JsonResponse
    {
        return $this->command($request, 'decision', fn (User $user, mixed $value, int $version): array => $this->corrections->decide($user, $correctionId, $value, $version));
    }

    /** @param callable(User,mixed,int):array<string,mixed> $run */
    private function command(Request $request, ?string $field, callable $run): JsonResponse
    {
        $input = $request->json()->all();
        $keys = array_filter([$field, 'recordVersion']);
        sort($keys);
        if (! PeopleValues::hasExactly($input, $keys) || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($run($this->user($request), $field === null ? null : $input[$field], $input['recordVersion']));
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @param array<string,mixed> $result */
    private function respond(array $result): JsonResponse
    {
        if ($result['status'] === 'ok') {
            return response()->json(['data' => $result['data']])->header('Cache-Control', 'private, no-store');
        }
        [$code, $message, $status] = self::ERRORS[$result['status']] ?? self::ERRORS['inaccessible'];

        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)->header('Cache-Control', 'private, no-store');
    }
}
