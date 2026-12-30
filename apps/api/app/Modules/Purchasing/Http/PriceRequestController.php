<?php

namespace App\Modules\Purchasing\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Purchasing\Services\OfferFiles;
use App\Modules\Purchasing\Services\PriceChoices;
use App\Modules\Purchasing\Services\PriceRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Asking suppliers for prices, typing their answers in, and choosing one (spec 364, parts 4 and 5). */
final class PriceRequestController extends Controller
{
    use PurchasingResponses;

    private const MAX_FILE_KILOBYTES = 10240;

    public function index(Request $request, string $contractId, PriceRequests $requests): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $requests->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, PriceRequests $requests): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['priceRequestId', 'materialRequestId', 'lineIds', 'supplierIds', 'answerBy', 'deliverTo', 'message']) && Str::isUuid($input['priceRequestId']);

        return $this->run($request, $valid, fn (User $user): array => $requests->send($user, $contractId, strtolower($input['priceRequestId']), $input));
    }

    public function addSuppliers(Request $request, string $contractId, string $priceRequestId, PriceRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['supplierIds', 'recordVersion']),
            fn (User $user): array => $requests->addSuppliers($user, $contractId, $priceRequestId, $input['supplierIds'], $input['recordVersion']));
    }

    public function remind(Request $request, string $contractId, string $priceRequestId, PriceRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['answerBy', 'recordVersion']),
            fn (User $user): array => $requests->remind($user, $contractId, $priceRequestId, $input['answerBy'], $input['recordVersion']));
    }

    public function saveOffer(Request $request, string $contractId, string $priceRequestId, string $offerId, PriceRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['offer', 'recordVersion']),
            fn (User $user): array => $requests->saveOffer($user, $contractId, $priceRequestId, $offerId, $input['offer'], $input['recordVersion']));
    }

    public function attachFile(Request $request, string $contractId, string $priceRequestId, string $offerId, OfferFiles $files): JsonResponse
    {
        $commandId = $request->input('commandId');
        $valid = array_diff(array_keys($request->all()), ['commandId', 'file']) === [] && Validator::make(['commandId' => $commandId, 'file' => $request->file('file')], [
            'commandId' => ['required', 'string', 'uuid'],
            'file' => ['required', 'file', 'mimetypes:'.implode(',', OfferFiles::MEDIA_TYPES), 'max:'.self::MAX_FILE_KILOBYTES],
        ])->passes();

        return $this->run($request, $valid, fn (User $user): array => $files->attach($user, $contractId, $priceRequestId, $offerId, $commandId, $request->file('file')));
    }

    public function file(Request $request, string $contractId, string $priceRequestId, string $offerId, OfferFiles $files): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        $file = $user instanceof User ? $files->open($user, $contractId, $priceRequestId, $offerId) : null;
        if ($file === null) {
            return $this->respond(['status' => 'inaccessible']);
        }

        return response()->streamDownload(static function () use ($file): void {
            fpassthru($file['stream']);
            fclose($file['stream']);
        }, $file['name'], ['Content-Type' => $file['mediaType'], 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0']);
    }

    public function choose(Request $request, string $contractId, string $priceRequestId, PriceChoices $choices): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['offerId', 'notLowestReason', 'fewSuppliersReason', 'recordVersion']) && Str::isUuid($input['offerId']);

        return $this->run($request, $valid, fn (User $user): array => $choices->choose(
            $user, $contractId, $priceRequestId, strtolower($input['offerId']), $input['notLowestReason'], $input['fewSuppliersReason'], $input['recordVersion'],
        ));
    }

    public function decide(Request $request, string $contractId, string $priceRequestId, PriceChoices $choices): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['decision', 'note', 'recordVersion']) && in_array($input['decision'], ['approve', 'send-back'], true);

        return $this->run($request, $valid, fn (User $user): array => $choices->decide(
            $user, $contractId, $priceRequestId, $input['decision'], $input['note'], $input['recordVersion'],
        ));
    }

    public function cancel(Request $request, string $contractId, string $priceRequestId, PriceRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['note', 'recordVersion']),
            fn (User $user): array => $requests->cancel($user, $contractId, $priceRequestId, $input['note'], $input['recordVersion']));
    }
}
