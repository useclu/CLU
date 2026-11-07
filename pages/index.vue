<script setup lang="ts">
import { definePageMeta, useHead } from '#imports'

// Page indépendante : aucune barre d'outils d'Editor ou de Métropole.
definePageMeta({ layout: false })

useHead({
  title: 'CLU — Choisissez votre espace',
  meta: [
    { name: 'description', content: 'Choisissez CLU Editor ou CLU Métropole.' },
  ],
})
</script>

<template>
  <main class="clu-choice">
    <div class="clu-logo" aria-label="CLU">CLU</div>

    <section class="choice-center" aria-labelledby="choice-title">
      <h1 id="choice-title">Qui veut utiliser CLU ?</h1>

      <nav class="choice-profiles" aria-label="Choisir un service CLU">
        <a class="choice-profile" href="/editor" aria-label="Ouvrir CLU Editor">
          <span class="profile-picture profile-editor" aria-hidden="true">
            <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M16 87H45C51 87 54 84 58 80L78 60C82 56 87 54 93 54H104" stroke="white" stroke-width="8" stroke-linecap="round"/>
              <path d="M16 29H40C46 29 50 32 54 37L82 72C86 77 90 79 96 79H104" stroke="white" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/>
              <circle cx="26" cy="87" r="7" fill="#2C5CB2" stroke="white" stroke-width="5"/>
              <circle cx="78" cy="60" r="7" fill="#2C5CB2" stroke="white" stroke-width="5"/>
              <circle cx="94" cy="79" r="7" fill="#2C5CB2" stroke="white" stroke-width="5"/>
            </svg>
          </span>
          <span class="profile-name">CLU Editor</span>
        </a>

        <a class="choice-profile" href="/game" aria-label="Ouvrir CLU Métropole">
          <span class="profile-picture profile-metropole" aria-hidden="true">
            <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M15 92V56H39V92M46 92V28H76V92M83 92V46H105V92" stroke="white" stroke-width="6" stroke-linejoin="round"/>
              <path d="M24 68H30M24 79H30M56 42H66M56 56H66M56 70H66M92 59H97M92 72H97" stroke="white" stroke-width="5" stroke-linecap="round"/>
              <path d="M12 96H108" stroke="white" stroke-width="6" stroke-linecap="round"/>
            </svg>
          </span>
          <span class="profile-name">CLU Métropole</span>
        </a>
      </nav>
    </section>
  </main>
</template>

<style scoped>
.clu-choice {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0;
  padding: 80px 20px;
  /* Léger halo en haut, comme un fond d'écran macOS très sombre. */
  background:
    radial-gradient(ellipse 70% 55% at 50% -8%, rgb(255 255 255 / 7%), transparent 70%),
    radial-gradient(ellipse 40% 35% at 38% 62%, rgb(44 92 178 / 14%), transparent 70%),
    radial-gradient(ellipse 40% 35% at 62% 62%, rgb(169 68 68 / 12%), transparent 70%),
    #121214;
  color: #fff;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.clu-logo {
  position: absolute;
  top: 27px;
  left: 35px;
  color: #fff;
  font-size: 25px;
  font-weight: 800;
  letter-spacing: -.06em;
  line-height: 1;
}

.choice-center {
  width: 100%;
  text-align: center;
}

.choice-center h1 {
  margin: 0 0 44px;
  color: #fff;
  font-size: clamp(27px, 4vw, 52px);
  font-weight: 500;
  letter-spacing: -.035em;
  line-height: 1.18;
}

.choice-profiles {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 22px;
}

.choice-profile {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 168px;
  gap: 15px;
  color: #999;
  text-decoration: none;
  cursor: pointer;
}

.profile-picture {
  position: relative;
  display: grid;
  place-items: center;
  width: 156px;
  height: 156px;
  border: 3px solid transparent;
  /* Coins d'icône d'app (≈ 22 %). */
  border-radius: 34px;
  /* Le dégradé couvre aussi la bordure (pas de liseré au repos). */
  background-origin: border-box;
  box-shadow:
    0 2px 6px rgb(0 0 0 / 30%),
    0 22px 44px -20px rgb(0 0 0 / 85%);
  transition:
    border-color .2s ease,
    box-shadow .3s cubic-bezier(.22, 1, .36, 1),
    transform .3s cubic-bezier(.22, 1, .36, 1);
}

/* Reflet du verre sur la moitié haute. */
.profile-picture::after {
  content: '';
  position: absolute;
  /* Recouvre aussi la bordure : le reflet suit le vrai bord. */
  inset: -3px;
  border-radius: inherit;
  background: linear-gradient(180deg, rgb(255 255 255 / 16%) 0%, transparent 58%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 28%);
  pointer-events: none;
}

.profile-picture svg {
  position: relative;
  width: 105px;
  height: 105px;
  filter: drop-shadow(0 2px 3px rgb(0 0 0 / 22%));
}

.profile-editor { background-image: linear-gradient(160deg, #3c71d3 0%, #2c5cb2 52%, #234b93 100%); }
.profile-metropole { background-image: linear-gradient(160deg, #c45b5b 0%, #a94444 52%, #8b3535 100%); }

.profile-name {
  font-size: 18px;
  font-weight: 500;
  letter-spacing: -.01em;
  line-height: 1.3;
  transition: color .2s ease;
}

.choice-profile:hover .profile-picture,
.choice-profile:focus-visible .profile-picture {
  border-color: #fff;
  transform: translateY(-4px) scale(1.03);
  box-shadow:
    0 4px 10px rgb(0 0 0 / 30%),
    0 30px 56px -22px rgb(0 0 0 / 90%);
}

.choice-profile:hover .profile-name,
.choice-profile:focus-visible .profile-name {
  color: #fff;
}

.choice-profile:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 8px;
  border-radius: 12px;
}

@media (max-width: 520px) {
  .clu-logo { top: 22px; left: 23px; font-size: 22px; }
  .choice-center h1 { margin-bottom: 36px; }
  .choice-profiles { gap: 12px; }
  .choice-profile { width: 138px; gap: 11px; }
  .profile-picture { width: 132px; height: 132px; border-radius: 29px; }
  .profile-picture svg { width: 94px; height: 94px; }
  .profile-name { font-size: 15px; }
}

@media (prefers-reduced-motion: reduce) {
  .profile-picture, .profile-name { transition: none; }
}
</style>
