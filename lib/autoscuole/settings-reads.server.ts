import { getAutoscuolaLocations } from "@/lib/actions/autoscuola-locations.actions";
import { getEvaluationSheet } from "@/lib/actions/autoscuole-evaluation.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import {
  getAutoscuolaInstructors,
  getAutoscuolaInstructorWeeklyAvailabilities,
  getAutoscuolaVehicles,
  getAutoscuolaVehicleWeeklyAvailabilities,
} from "@/lib/actions/autoscuole.actions";
import { getCompanyDocuments } from "@/lib/actions/company-documents.actions";
import { getCompanyPlan } from "@/lib/actions/company-plan.actions";
import { getCurrentCompany } from "@/lib/actions/company.actions";
import { getSalaQuizSettings } from "@/lib/actions/sala-quiz.actions";
import { getMyProfile } from "@/lib/actions/user.actions";

/** Le sole letture ammesse da `/api/autoscuole/settings-read/[what]`: tutte senza parametri e in sola lettura. */
export const SETTINGS_READS = {
  settings: getAutoscuolaSettings,
  instructors: getAutoscuolaInstructors,
  vehicles: getAutoscuolaVehicles,
  "instructor-weeks": getAutoscuolaInstructorWeeklyAvailabilities,
  "vehicle-weeks": getAutoscuolaVehicleWeeklyAvailabilities,
  locations: getAutoscuolaLocations,
  evaluation: getEvaluationSheet,
  "sala-quiz": getSalaQuizSettings,
  plan: getCompanyPlan,
  documents: getCompanyDocuments,
  company: getCurrentCompany,
  profile: getMyProfile,
} as const;

export type SettingsRead = keyof typeof SETTINGS_READS;
export type SettingsReadResult<K extends SettingsRead> = Awaited<ReturnType<(typeof SETTINGS_READS)[K]>>;
