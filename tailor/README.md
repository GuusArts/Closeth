# De kleermaker

Maakt van één platte foto een kledingstuk in 3D. Draait helemaal in de telefoon (of browser):
geen server, geen sleutel, geen kosten, en je foto gaat nergens heen.

## Zo werkt het

1. **Kijken** (`net.js`). Een klein eigen netwerk (991.477 getallen, 1,3 MB) zoekt hals, schouders, oksels,
   boorden, zoom en kruis op de uitgeknipte foto, en ziet welke donkere vlekken schaduw zijn in plaats van stof.
2. **Patroon tekenen** (`pattern.js`). Die punten verdelen de foto in panden en mouwen. De foto ís het naaipatroon:
   elk punt van de stof weet welk stukje foto erbij hoort. De schaduwen van oude kreukels gaan eraf (`fabric.js`).
3. **Naaien** (`sim.js`, `body.js`). De panden worden om een onzichtbaar lichaam aan elkaar gezet en vallen dan
   als echte stof: rek, buiging en zwaartekracht. In een outfit wordt van binnen naar buiten genaaid, dus het shirt eerst en
   dan de jas eroverheen.
4. **Laten zien** (`view.js`, `stage.js`). Licht, weefsel, naden, omgeslagen randen en een zachte schaduw, met three.js.

Een capuchon (`hood.js`) wordt een eigen ronde vorm die op de hals komt te staan. Schoenen (`shoe.js`) en mutsen of tassen (`puff.js`) hebben geen naaipatroon; die krijgen een eigen vorm uit hun omtrek.

De achterkant is een gok. De foto laat die niet zien, dus de kleermaker maakt er doorlopende stof van zonder kraag of opdruk.

## Aanpassen

De app gebruikt één kant-en-klaar bestand, `mobile/src/lib/tailor-page.ts`. Na een wijziging hier:

```bash
npm install
```

```bash
npm run build
```

Het netwerk opnieuw trainen staat in `ml/README.md`, hoofdstuk 4.
