/**
 * Mode carrière — le temps du jeu. Une carrière commence à la date réelle de
 * sa création ; chaque contrat commence à la date où le précédent s'est
 * terminé, et la fait avancer jour après jour. Le parcours se lit comme un
 * vrai calendrier professionnel.
 */
import { CAREER_NOTIFICATION_LIMIT } from '../../config/career'
import type { GameCareerNotification, GameCareerProfile } from '../../types/career'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isCareerDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))))
}

/** Date locale du jour (AAAA-MM-JJ). */
export function careerTodayDate(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function careerAddDays(date: string, days: number) {
  const base = isCareerDate(date) ? date : careerTodayDate()
  const value = new Date(Date.UTC(Number(base.slice(0, 4)), Number(base.slice(5, 7)) - 1, Number(base.slice(8, 10))))
  value.setUTCDate(value.getUTCDate() + Math.round(days))
  return value.toISOString().slice(0, 10)
}

/** Date de jeu du jour `day` d'une partie commencée le `calendarStartDate` (jour 1). */
export function careerDateOfSimulationDay(calendarStartDate: string, day: number) {
  return careerAddDays(calendarStartDate, Math.max(1, Math.floor(day)) - 1)
}

/** Jours écoulés entre deux dates de jeu. */
export function careerDaysBetween(from: string, to: string) {
  if (!isCareerDate(from) || !isCareerDate(to)) return 0
  const a = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)))
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)))
  return Math.round((b - a) / 86_400_000)
}

let notificationCounter = 0

/** Ajoute un message en tête de la boîte de réception (les plus anciens s'effacent). */
export function pushCareerNotification(
  profile: GameCareerProfile,
  notification: Omit<GameCareerNotification, 'id' | 'at' | 'gameDate' | 'read'> & Partial<Pick<GameCareerNotification, 'id' | 'at' | 'gameDate'>>,
) {
  notificationCounter += 1
  const at = notification.at ?? new Date().toISOString()
  const entry: GameCareerNotification = {
    ...notification,
    id: notification.id ?? `n-${Date.now().toString(36)}-${notificationCounter}`,
    at,
    gameDate: notification.gameDate ?? profile.calendarDate,
    read: false,
  }
  // Un même message (même identifiant) n'est jamais empilé deux fois.
  profile.notifications = [entry, ...profile.notifications.filter(item => item.id !== entry.id)].slice(0, CAREER_NOTIFICATION_LIMIT)
  return entry
}

export function careerUnreadCount(profile: Pick<GameCareerProfile, 'notifications'> | null | undefined) {
  return profile?.notifications.filter(item => !item.read).length ?? 0
}
