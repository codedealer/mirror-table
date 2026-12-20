import type { DiceProfileId, RollEvaluationResult, SystemProfile } from '~/models/Dice';
import { isDiceParseError, isDiceProfileRequiredError } from '~/models/Dice';
import { evaluateDiceExpression } from '~/utils/dice-evaluator';
import { Dnd5eProfile, NimbleProfile } from '~/utils/dice-lowering';
import { cryptoRNG, randomOrgRNG } from '~/utils/dice-rng';

export interface DiceProfileOption {
  id: DiceProfileId;
  label: string;
  profile?: SystemProfile;
}

export const diceProfileOptions: DiceProfileOption[] = [
  { id: 'none', label: 'No profile' },
  { id: 'nimble5e', label: 'Nimble 5e', profile: NimbleProfile },
  { id: 'dnd5e', label: 'D&D 5e', profile: Dnd5eProfile },
];

interface RollDraft {
  expression: string;
  profileId: DiceProfileId;
}

const MAX_HISTORY = 50;
const diceRNG = import.meta.dev ? cryptoRNG : randomOrgRNG;

export const useDiceRoller = () => {
  const expression = ref('');
  const profileId = ref<DiceProfileId>('none');
  const result = ref<RollEvaluationResult>();
  const error = ref<string>();
  const rolling = ref(false);

  const history = ref<{ result: RollEvaluationResult; profileId: DiceProfileId }[]>([]);
  // A fresh roll starts at 0; a fresh draft starts before the newest entry.
  let position = -1;
  let parkedDraft: RollDraft | undefined;

  const activeProfile = computed<SystemProfile | undefined>(() => {
    return diceProfileOptions.find(option => option.id === profileId.value)?.profile;
  });

  const roll = async (): Promise<boolean> => {
    if (!expression.value.trim() || rolling.value)
      return false;

    rolling.value = true;
    error.value = undefined;

    try {
      const rolledProfileId = profileId.value;
      const evaluated = await evaluateDiceExpression(expression.value, diceRNG, activeProfile.value);
      result.value = evaluated;
      history.value.unshift({ result: evaluated, profileId: rolledProfileId });
      if (history.value.length > MAX_HISTORY)
        history.value.pop();
      position = 0;
      parkedDraft = undefined;
      return true;
    } catch (err) {
      if (isDiceParseError(err)) {
        error.value = `Could not parse "${err.expression}": ${err.message}`;
      } else if (isDiceProfileRequiredError(err)) {
        error.value = `Activate the "${err.requiredProfile}" profile to roll this expression`;
      } else {
        error.value = err instanceof Error ? err.message : 'Unexpected error while rolling';
      }
      return false;
    } finally {
      rolling.value = false;
    }
  };

  const showHistoryEntry = (index: number): boolean => {
    const entry = history.value[index];
    if (!entry)
      return false;

    parkedDraft ??= { expression: expression.value, profileId: profileId.value };
    position = index;
    expression.value = entry.result.expression;
    profileId.value = entry.profileId;
    result.value = entry.result;
    error.value = undefined;
    return true;
  };

  const loadDraft = (draft: RollDraft | undefined): boolean => {
    if (!draft)
      return false;

    position = -1;
    parkedDraft = undefined;
    expression.value = draft.expression;
    profileId.value = draft.profileId;
    result.value = undefined;
    error.value = undefined;
    return true;
  };

  const showPrevious = () => showHistoryEntry(Math.min(position + 1, history.value.length - 1));

  const showNext = (): boolean => {
    if (position > 0)
      return showHistoryEntry(position - 1);
    loadDraft(parkedDraft);
    return false;
  };

  return {
    expression,
    profileId,
    result,
    error,
    rolling,
    history,
    roll,
    showHistoryEntry,
    loadDraft,
    showPrevious,
    showNext,
  };
};
