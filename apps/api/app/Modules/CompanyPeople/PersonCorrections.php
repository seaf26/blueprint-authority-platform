<?php

namespace App\Modules\CompanyPeople;

use App\Models\User;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** A person asks HR to correct their own record; HR answers "corrected" or "not changed" with a reason (spec 368). */
final readonly class PersonCorrections
{
    private const OPEN_LIMIT = 3;

    public function __construct(private CompanyPeopleAccess $access, private CompanyPeople $people) {}

    /** @return array<string,mixed> */
    public function ask(User $user, string $personId, mixed $message): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled'] || $member['personId'] !== $personId) {
            return ['status' => 'inaccessible'];
        }
        $text = PeopleValues::note($message, 1000);
        if ($text === null) {
            return ['status' => 'invalid'];
        }
        $asked = DB::transaction(function () use ($member, $personId, $text): bool {
            DB::table('company_people')->where('id', $personId)->lockForUpdate()->value('id');
            if (DB::table('company_person_corrections')->where('person_id', $personId)->where('state', 'open')->count() >= self::OPEN_LIMIT) {
                return false;
            }
            DB::table('company_person_corrections')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $member['companyId'], 'person_id' => $personId,
                'message_encrypted' => Crypt::encryptString($text), 'state' => 'open', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->access->record($member, 'correction-asked', $personId);

            return true;
        });

        return $asked ? $this->people->show($user, $personId) : ['status' => 'too-many'];
    }

    /** @return array<string,mixed> */
    public function decide(User $user, string $correctionId, mixed $value, int $version): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled']) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canManage']) {
            return ['status' => 'denied'];
        }
        if (! PeopleValues::hasExactly($value, ['answer', 'state']) || ! in_array($value['state'], ['done', 'refused'], true)) {
            return ['status' => 'invalid'];
        }
        $answer = $value['answer'] === null ? null : PeopleValues::note($value['answer'], 500);
        // A refusal always says why.
        if (($value['answer'] !== null || $value['state'] === 'refused') && $answer === null) {
            return ['status' => 'invalid'];
        }
        $result = DB::transaction(function () use ($member, $correctionId, $value, $answer, $version): array {
            $row = DB::table('company_person_corrections')->where('id', $correctionId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ($row->state !== 'open' || (int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            DB::table('company_person_corrections')->where('id', $correctionId)->update([
                'state' => $value['state'], 'answer_encrypted' => $answer === null ? null : Crypt::encryptString($answer),
                'record_version' => $version + 1, 'decided_at' => now(), 'decided_by_account_id' => $member['accountId'], 'updated_at' => now(),
            ]);
            $this->access->record($member, 'correction-'.$value['state'], (string) $row->person_id);

            return ['status' => 'saved', 'personId' => (string) $row->person_id];
        });

        return $result['status'] === 'saved' ? $this->people->show($user, $result['personId']) : $result;
    }
}
