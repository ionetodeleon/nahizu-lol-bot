# Precisión del asistente de voz y texto

Set de evaluación: 227 frases (escritas y transcriptas, con errores típicos de voz) en `packages/shared/test/fixtures/assistant-eval.ts`. Se corre con `pnpm --filter @lolcoach/server exec tsx scripts/assistant-eval.ts <legacy|rules|ai>`.

**Antes → después (solo reglas, sin IA): 76,7 % → 97,8 %** (en lo que las reglas cubren: 78,3 % → 100 %). La IA se suma encima para el 2,2 % de lenguaje libre; su precisión real la mide la corrida diaria (`.github/workflows/assistant-eval.yml`, falla por debajo de 95 %).

## Asistente anterior (v0.9.2)

Frases: 227 · aciertos: 174 · **precisión: 76,7 %**
En lo que las reglas cubren (221): **78,3 %**

| Intención | Frases | Aciertos | Precisión |
|---|---|---|---|
| spell_used | 139 | 106 | 76,3 % |
| spell_query | 22 | 22 | 100,0 % |
| build_question | 20 | 14 | 70,0 % |
| matchup_question | 15 | 5 | 33,3 % |
| objective_query | 19 | 15 | 78,9 % |
| unknown | 12 | 12 | 100,0 % |

<details><summary>Fallos</summary>

- «yinx gasto flas» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «jinx flasheó» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «jinx flas» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «jinx gastó flasch» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «lee gastó flash» → esperaba [spell_used · Lee Sin · flash], entendió [unknown]
- «jungla flasheó» → esperaba [spell_used · Lee Sin · flash], entendió [unknown]
- «mid tepeó» → esperaba [spell_used · Syndra · teleport], entendió [unknown]
- «el mid gastó tele» → esperaba [spell_used · Syndra · teleport], entendió [unknown]
- «syndra tepeó» → esperaba [spell_used · Syndra · teleport], entendió [unknown]
- «syndra prendió» → esperaba [spell_used · Syndra · ignite], entendió [unknown]
- «malphite flasheó» → esperaba [spell_used · Malphite · flash], entendió [unknown]
- «top tepeó» → esperaba [spell_used · Malphite · teleport], entendió [unknown]
- «jinx gastó flash hace 30 segundos» → esperaba [spell_used · Jinx · flash · min 9.5], entendió [spell_used · Jinx · flash]
- «jinx gastó flash hace 1 minuto» → esperaba [spell_used · Jinx · flash · min 9], entendió [spell_used · Jinx · flash]
- «jinx gastó flash al minuto 8» → esperaba [spell_used · Jinx · flash · min 8], entendió [spell_used · Jinx · flash]
- «jinx gastó flash en el minuto 8» → esperaba [spell_used · Jinx · flash · min 8], entendió [spell_used · Jinx · flash]
- «jinx gastó flash a los 9:20» → esperaba [spell_used · Jinx · flash · min 9.33], entendió [spell_used · Jinx · flash]
- «jinx flash 9:20» → esperaba [spell_used · Jinx · flash · min 9.33], entendió [spell_used · Jinx · flash]
- «el jungla gastó flash hace 45 segundos» → esperaba [spell_used · Lee Sin · flash · min 9.25], entendió [spell_used · Lee Sin · flash]
- «jhin gastó flash» → esperaba [spell_used · Jhin · flash], entendió [unknown]
- «jhin sin f» → esperaba [spell_used · Jhin · flash], entendió [unknown]
- «jin gastó flash» → esperaba [spell_used · flash · ¿Jinx o Jhin?], entendió [spell_used · Jinx · flash]
- «jin sin flash» → esperaba [spell_used · flash · ¿Jinx o Jhin?], entendió [spell_used · Jinx · flash]
- «jin no tiene f» → esperaba [spell_used · flash · ¿Jinx o Jhin?], entendió [spell_used · Jinx · flash]
- «¿jinx gastó flash?» → esperaba [spell_used · Jinx · flash], entendió [spell_query · Jinx · flash]
- «¿gastó flash la jinx?» → esperaba [spell_used · Jinx · flash], entendió [spell_query · Jinx · flash]
- «¿gastó flash el jungla?» → esperaba [spell_used · Lee Sin · flash], entendió [spell_query · Lee Sin · flash]
- «¿gastó tp el top?» → esperaba [spell_used · Malphite · teleport], entendió [spell_query · Malphite · teleport]
- «qué construyo» → esperaba [build_question], entendió [unknown]
- «build contra malphite» → esperaba [build_question · Malphite], entendió [unknown]
- «qué me armo contra el top» → esperaba [build_question · Malphite], entendió [build_question]
- «¿qué construyo contra la syndra?» → esperaba [build_question · Syndra], entendió [matchup_question · Syndra]
- «qué me compro contra el jungla» → esperaba [build_question · Lee Sin], entendió [build_question]
- «cómo le gano a malphite» → esperaba [matchup_question · Malphite], entendió [unknown]
- «como juego contra malphite» → esperaba [matchup_question · Malphite], entendió [unknown]
- «matchup contra malphite» → esperaba [matchup_question · Malphite], entendió [unknown]
- «¿cómo le gano a la jinx?» → esperaba [matchup_question · Jinx], entendió [unknown]
- «cómo juego contra jinx» → esperaba [matchup_question · Jinx], entendió [unknown]
- «cómo juego contra el jungla» → esperaba [matchup_question · Lee Sin], entendió [unknown]
- «contra quién juego» → esperaba [matchup_question], entendió [unknown]
- «cómo gano mi línea» → esperaba [matchup_question], entendió [unknown]
- «cuándo sale el nashor» → esperaba [objective_query · baron], entendió [unknown]
- «cuándo salen los inhibidores» → esperaba [objective_query · inhibitor], entendió [matchup_question]
- «cuándo reaparece el inhibidor» → esperaba [objective_query · inhibitor], entendió [matchup_question]
- «¿cuándo vuelve el inhibidor?» → esperaba [objective_query · inhibitor], entendió [matchup_question]
- «kai gastó flash» → esperaba [spell_used · Kai’Sa · flash], entendió [unknown]
- «chogath tepeó» → esperaba [spell_used · Cho’Gath · teleport], entendió [unknown]
- «cómo juego contra kaisa» → esperaba [matchup_question · Kai’Sa], entendió [unknown]
- «el gordo de arriba se quedó sin el salto» → esperaba [spell_used · Malphite · flash], entendió [unknown]
- «la de la selva gastó el salto» → esperaba [spell_used · Lee Sin · flash], entendió [unknown]
- «el tirador rival ya no tiene el salto» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «qué le compro a esa que pega con cohetes» → esperaba [build_question · Jinx], entendió [unknown]
- «cómo le hago frente al mago del medio» → esperaba [matchup_question · Syndra], entendió [unknown]

</details>

## Reglas nuevas (v0.9.3)

Frases: 227 · aciertos: 222 · **precisión: 97,8 %**
En lo que las reglas cubren (221): **100,0 %**

| Intención | Frases | Aciertos | Precisión |
|---|---|---|---|
| spell_used | 139 | 136 | 97,8 % |
| spell_query | 22 | 22 | 100,0 % |
| build_question | 20 | 19 | 95,0 % |
| matchup_question | 15 | 14 | 93,3 % |
| objective_query | 19 | 19 | 100,0 % |
| unknown | 12 | 12 | 100,0 % |

<details><summary>Fallos</summary>

- «el gordo de arriba se quedó sin el salto» → esperaba [spell_used · Malphite · flash], entendió [unknown]
- «la de la selva gastó el salto» → esperaba [spell_used · Lee Sin · flash], entendió [unknown]
- «el tirador rival ya no tiene el salto» → esperaba [spell_used · Jinx · flash], entendió [unknown]
- «qué le compro a esa que pega con cohetes» → esperaba [build_question · Jinx], entendió [build_question]
- «cómo le hago frente al mago del medio» → esperaba [matchup_question · Syndra], entendió [unknown]

</details>
