<?php

namespace App\Modules\CompanyLoans;

use App\Models\User;
use App\Modules\CompanyLeave\LeaveAccess;
use App\Modules\CompanyPeople\CompanyPeopleAccess;

/**
 * Who reads and answers loans (spec 379), always inside the reader's own company. The HR Officer checks, a director
 * approves, the company's finance role records what was paid and taken back. A manager on site has no part in it, and
 * nobody ever answers for themselves.
 */
final readonly class LoanAccess
{
    /** The contractor's Accountant comes with the Accounting module. Until someone holds the role, an HR Officer records. */
    private const PAYING = ['contractor-accountant', 'owner-finance'];

    public function __construct(private LeaveAccess $leave, private CompanyPeopleAccess $people) {}

    /**
     * Null when HR is off, and for a person with no part in it.
     *
     * @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool,isPayer:bool}|null
     */
    public function viewer(User $user): ?array
    {
        $member = $this->people->member($user);
        if ($member === null || ! $member['enabled']) {
            return null;
        }
        $viewer = $this->viewerFor($member['accountId'], $member['companyId'], $member['personId'], $member['canManage']);

        return self::readsAll($viewer) || $viewer['personId'] !== null ? $viewer : null;
    }

    /** @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool,isPayer:bool} */
    public function viewerFor(string $accountId, string $companyId, ?string $personId, bool $isHr): array
    {
        return [...$this->leave->viewerFor($accountId, $companyId, $personId, $isHr), 'isPayer' => in_array($accountId, $this->finance($companyId), true)];
    }

    /** @param array{isHr:bool,isDirector:bool,isPayer:bool} $viewer */
    public static function readsAll(array $viewer): bool
    {
        return $viewer['isHr'] || $viewer['isDirector'] || $viewer['isPayer'];
    }

    /**
     * Read once for a list of loans.
     *
     * @return array{hr:list<string>,directors:list<string>,finance:list<string>}
     */
    public function parts(string $companyId): array
    {
        return ['hr' => $this->leave->hrOfficers($companyId), 'directors' => $this->leave->directors($companyId), 'finance' => $this->finance($companyId)];
    }

    /**
     * Accounts that make the next step on this loan, never the person themselves.
     *
     * @param  array{hr:list<string>,directors:list<string>,finance:list<string>}  $parts
     * @param  object  $loan  a row of LoanBook
     * @return list<string>
     */
    public static function next(array $parts, object $loan): array
    {
        return match ($loan->state) {
            'asked' => self::checkers($parts, $loan->person_account, $loan->entered_by_account_id),
            'checked' => self::approvers($parts, $loan->person_account, $loan->checked_by_account_id),
            'approved', 'running', 'closed' => self::payers($parts, $loan->person_account),
            default => [],
        };
    }

    /**
     * HR Officers, or a director for the only HR Officer. Whoever wrote the request for someone else comes last.
     *
     * @param  array{hr:list<string>,directors:list<string>,finance:list<string>}  $parts
     * @return list<string>
     */
    public static function checkers(array $parts, ?string $person, ?string $enteredBy): array
    {
        return self::ratherNot(self::firstOf([$parts['hr'], $parts['directors']], $person), $enteredBy);
    }

    /**
     * Directors; whoever checked it only when there is no other.
     *
     * @param  array{hr:list<string>,directors:list<string>,finance:list<string>}  $parts
     * @return list<string>
     */
    public static function approvers(array $parts, ?string $person, ?string $checkedBy): array
    {
        return self::ratherNot(self::firstOf([$parts['directors']], $person), $checkedBy);
    }

    /**
     * @param  array{hr:list<string>,directors:list<string>,finance:list<string>}  $parts
     * @return list<string>
     */
    public static function payers(array $parts, ?string $person): array
    {
        return self::firstOf([$parts['finance'], $parts['hr'], $parts['directors']], $person);
    }

    public function hasDirector(string $companyId): bool
    {
        return $this->leave->directors($companyId) !== [];
    }

    /** @return list<string> */
    private function finance(string $companyId): array
    {
        return $this->leave->holders($companyId, self::PAYING);
    }

    /**
     * @param  list<list<string>>  $steps
     * @return list<string> the first step that holds somebody other than the person
     */
    private static function firstOf(array $steps, ?string $person): array
    {
        foreach ($steps as $accounts) {
            $others = array_values(array_diff($accounts, [$person]));
            if ($others !== []) {
                return $others;
            }
        }

        return [];
    }

    /**
     * @param  list<string>  $accounts
     * @return list<string>
     */
    private static function ratherNot(array $accounts, ?string $accountId): array
    {
        $others = array_values(array_diff($accounts, [$accountId]));

        return $others === [] ? $accounts : $others;
    }
}
