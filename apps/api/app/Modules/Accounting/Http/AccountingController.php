<?php

namespace App\Modules\Accounting\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Accounting\AccountingBills;
use App\Modules\Accounting\AccountingOverview;
use App\Modules\Accounting\AccountingPapers;
use App\Modules\Accounting\AccountingSetup;
use App\Modules\Accounting\BankMatching;
use App\Modules\Accounting\MoneyDue;
use App\Modules\Accounting\MonthlyFile;
use App\Modules\Accounting\PettyCash;
use App\Modules\Accounting\ProjectCosts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** A contractor company's own books (spec 370). Everyone outside the company gets 404 for every address here. */
final class AccountingController extends Controller
{
    private const FILE_KILOBYTES = 10240;

    public function overview(Request $request, AccountingOverview $overview): JsonResponse
    {
        return $this->respond($overview->show($this->person($request)));
    }

    public function start(Request $request, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->start($this->person($request), $request->json()->all()));
    }

    public function setLimit(Request $request, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->setLimit($this->person($request), $request->json()->all()));
    }

    public function addAccount(Request $request, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->saveAccount($this->person($request), null, $request->json()->all()));
    }

    public function changeAccount(Request $request, string $accountId, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->saveAccount($this->person($request), $accountId, $request->json()->all()));
    }

    public function approveList(Request $request, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->approveList($this->person($request), $request->json()->all()));
    }

    public function addOutsideProject(Request $request, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->saveOutsideProject($this->person($request), null, $request->json()->all()));
    }

    public function changeOutsideProject(Request $request, string $projectId, AccountingSetup $setup): JsonResponse
    {
        return $this->respond($setup->saveOutsideProject($this->person($request), $projectId, $request->json()->all()));
    }

    public function bills(Request $request, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->index($this->person($request)));
    }

    public function bill(Request $request, string $billId, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->show($this->person($request), $billId));
    }

    public function saveBill(Request $request, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->save($this->person($request), $request->json()->all()));
    }

    public function billStep(Request $request, string $billId, string $step, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->step($this->person($request), $billId, $step, $request->json()->all()));
    }

    public function payBill(Request $request, string $billId, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->pay($this->person($request), $billId, $request->json()->all()));
    }

    public function cancelPayment(Request $request, string $paymentId, AccountingBills $bills): JsonResponse
    {
        return $this->respond($bills->cancelPayment($this->person($request), $paymentId, $request->json()->all()));
    }

    public function moneyDue(Request $request, MoneyDue $due): JsonResponse
    {
        return $this->respond($due->index($this->person($request)));
    }

    public function splitCertificate(Request $request, string $claimId, MoneyDue $due): JsonResponse
    {
        return $this->respond($due->split($this->person($request), $claimId, $request->json()->all()));
    }

    public function addOutsideCertificate(Request $request, MoneyDue $due): JsonResponse
    {
        return $this->respond($due->addOutside($this->person($request), $request->json()->all()));
    }

    public function receiveOutside(Request $request, string $certificateId, MoneyDue $due): JsonResponse
    {
        return $this->respond($due->receiveOutside($this->person($request), $certificateId, $request->json()->all()));
    }

    public function cancelOutside(Request $request, string $certificateId, MoneyDue $due): JsonResponse
    {
        return $this->respond($due->cancelOutside($this->person($request), $certificateId, $request->json()->all()));
    }

    public function pettyCash(Request $request, PettyCash $petty): JsonResponse
    {
        return $this->respond($petty->index($this->person($request)));
    }

    public function openFloat(Request $request, PettyCash $petty): JsonResponse
    {
        return $this->respond($petty->openFloat($this->person($request), $request->json()->all()));
    }

    public function changeFloat(Request $request, string $floatId, PettyCash $petty): JsonResponse
    {
        return $this->respond($petty->changeFloat($this->person($request), $floatId, $request->json()->all()));
    }

    public function addPetty(Request $request, string $floatId, PettyCash $petty): JsonResponse
    {
        return $this->respond($petty->add($this->person($request), $floatId, $request->json()->all()));
    }

    public function decidePetty(Request $request, string $moveId, string $step, PettyCash $petty): JsonResponse
    {
        return $this->respond($petty->decide($this->person($request), $moveId, $step, $request->json()->all()));
    }

    public function costs(Request $request, ProjectCosts $costs): JsonResponse
    {
        return $this->respond($costs->index($this->person($request)));
    }

    public function proposeBudget(Request $request, string $placeId, ProjectCosts $costs): JsonResponse
    {
        return $this->respond($costs->propose($this->person($request), $placeId, $request->json()->all()));
    }

    public function decideBudget(Request $request, string $budgetId, string $step, ProjectCosts $costs): JsonResponse
    {
        return $this->respond($costs->decide($this->person($request), $budgetId, $step, $request->json()->all()));
    }

    public function monthlyFiles(Request $request, MonthlyFile $files): JsonResponse
    {
        return $this->respond($files->index($this->person($request), $request->query('month')));
    }

    public function makeMonthlyFile(Request $request, MonthlyFile $files): JsonResponse
    {
        return $this->respond($files->make($this->person($request), $request->json()->all()));
    }

    public function monthlyFile(Request $request, string $fileId, MonthlyFile $files): JsonResponse
    {
        return $this->respond($files->show($this->person($request), $fileId));
    }

    public function monthlyFileImported(Request $request, string $fileId, MonthlyFile $files): JsonResponse
    {
        return $this->respond($files->imported($this->person($request), $fileId));
    }

    public function bank(Request $request, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->index($this->person($request), $request->query('statement')));
    }

    public function startBank(Request $request, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->start($this->person($request), $request->json()->all()));
    }

    public function checkStatement(Request $request, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->check($this->person($request), $request->json()->all()));
    }

    public function importStatement(Request $request, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->import($this->person($request), $request->json()->all()));
    }

    public function acceptPairs(Request $request, string $statementId, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->accept($this->person($request), $statementId, $request->json()->all()));
    }

    public function answerLine(Request $request, string $lineId, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->answer($this->person($request), $lineId, $request->json()->all()));
    }

    public function statementStep(Request $request, string $statementId, string $step, BankMatching $bank): JsonResponse
    {
        return $this->respond($bank->step($this->person($request), $statementId, $step, $request->json()->all()));
    }

    public function addPaper(Request $request, string $kind, string $ownerId, AccountingPapers $papers): JsonResponse
    {
        $file = $request->file('file');
        if (! $file instanceof UploadedFile || ! $file->isValid() || $file->getSize() > self::FILE_KILOBYTES * 1024 || array_keys($request->all()) !== ['file']) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($papers->add($this->person($request), $kind, $ownerId, $file));
    }

    public function paper(Request $request, string $paperId, AccountingPapers $papers): JsonResponse|StreamedResponse
    {
        $result = $papers->open($this->person($request), $paperId);
        if ($result['status'] !== 'ready') {
            return $this->respond($result);
        }
        $stream = $result['stream'];

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                fclose($stream);
            }
        }, 200, [
            'Content-Type' => $result['mediaType'], 'Content-Disposition' => 'inline; filename="paper"',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    private function person(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @param  array<string,mixed>  $result */
    private function respond(array $result): JsonResponse
    {
        [$code, $message, $status] = match ($result['status']) {
            'ready', 'saved' => ['', '', 200],
            'notStarted' => ['NOT_STARTED', 'The Accountant has not started the books yet.', 409],
            'conflict' => ['VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409],
            'wrongState' => ['WRONG_STATE', 'This step is not open any more. Reload the page.', 409],
            'duplicateBill' => ['DUPLICATE_BILL', 'This supplier already has a bill with this number.', 409],
            'duplicateCertificate' => ['DUPLICATE_CERTIFICATE', 'This project already has a certificate with this number.', 409],
            'duplicateFloat' => ['DUPLICATE_FLOAT', 'This person already holds petty cash here.', 409],
            'floatInUse' => ['FLOAT_IN_USE', 'It still has cash in hand or work that waits.', 409],
            'hasPayments' => ['HAS_PAYMENTS', 'Money was already recorded on it.', 409],
            'locked' => ['LOCKED', 'The parts of this certificate cannot change any more.', 409],
            'notReady' => ['NOT_READY', 'The list, a code or a certificate is not ready for the file.', 409],
            'nothingToSend' => ['NOTHING_TO_SEND', 'There is nothing new for this file.', 409],
            'tooMany' => ['TOO_MANY_FILES', 'This record has five files already.', 409],
            'alreadyImported' => ['ALREADY_IMPORTED', 'Every row of this statement was imported before.', 409],
            'statementOpen' => ['STATEMENT_OPEN', 'Finish the open statement first.', 409],
            'sameRows' => ['SAME_ROWS', 'Some rows were already imported in other words.', 409],
            'statementGap' => ['STATEMENT_GAP', 'This statement does not continue from the last one.', 409],
            'onStatement' => ['ON_STATEMENT', 'It is paired with a line of the bank statement.', 409],
            'beforeStart' => ['BEFORE_START', 'Every row is from before the books started.', 422],
            'rowsDiffer' => ['ROWS_DIFFER', 'The rows do not lead from the opening to the closing balance.', 422],
            'pairDiffers' => ['PAIR_DIFFERS', 'The recorded payments are not free, or not exactly this amount.', 422],
            'notBalanced' => ['NOT_BALANCED', 'A line has no answer, or the two balances differ.', 422],
            'fileNeeded' => ['FILE_NEEDED', 'Add the paper first.', 422],
            'reasonNeeded' => ['REASON_NEEDED', 'Write a reason.', 422],
            'tooMuch' => ['TOO_MUCH', 'This is more than what is left.', 422],
            'doesNotAddUp' => ['DOES_NOT_ADD_UP', 'The parts do not give the approved amount.', 422],
            'invalid' => ['VALIDATION_FAILED', 'Some values are not allowed.', 422],
            'ownRecord' => ['OWN_RECORD', 'You entered this, so another person must decide.', 403],
            'needsDirector' => ['NEEDS_DIRECTOR', 'Only the Director can approve this amount.', 403],
            'denied' => ['FORBIDDEN', 'Your role cannot do this step.', 403],
            'unavailable' => ['UNAVAILABLE', 'The file cannot be opened now.', 503],
            default => ['NOT_FOUND', 'Not found in your company.', 404],
        };
        if ($status === 200) {
            return response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store');
        }

        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503]], $status);
    }
}
