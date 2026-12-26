# De kleermaker

Maakt van één platte foto een kledingstuk in 3D. Draait helemaal in de telefoon (of browser):
geen server, geen sleutel, geen kosten, en je foto gaat nergens heen.

## Zo werkt het

1. **Kijken** (`net.js`). Een klein eigen netwerk (991.477 getallen, 1,3 MB) zoekt hals, schouders, oksels,
   boorden, zoom en kruis op de uitgeknipte foto, en ziet welke donkere vlekken schaduw zijn in plaats van stof.
2. **Patroon tekenen** (`pattern.js`). Die punten verdelen de foto in panden en mouwen. De foto ís het naaipatroon:
   elk punt van de stof weet welk stukje foto erbij hoort. De schaduwen van oude kreukels gaan eraf (`fabric.js`).
3. **Naaien** (`sim.js`, `body.js`). De panden worden om een onzichtbaar lichaam aan elkaar gezet en vallen dan
   als echte stof: rek, buiging en zwaartekracht, per stof anders (`VALT`). Eerst grof, met de armen iets omhoog; daarna wordt elk vakje stof vier vakjes
   (`drape.js`) en zakken de armen, zodat er plooien ontstaan op de plekken waar kleding echt plooit. In een outfit wordt van
   binnen naar buiten genaaid. Wat al genaaid is blijft bewaard: een jas uit- of weer aantrekken kost bijna niets.
4. **Bewegen** (`rig.js`, `leven.js`, `live.js`). Het lijf ademt, wiegt, draait en springt. De stof wordt elk beeldje opnieuw
   doorgerekend op een grove kooi; de fijne plooien liften daarop mee in de videokaart. Lagen blijven over elkaar heen liggen.
5. **Laten zien** (`stof.js`, `view.js`, `stage.js`). Elke soort stof heeft zijn eigen weefsel, glans, stugheid en haartjes:
   denim, keper, tweed, katoen, linnen, jersey, breisel, satijn, leer, suède, corduroy en nylon. `kindOf` kiest op basis van wat
   de app van het stuk weet. De schaduwen en glans die al in de foto zaten gaan eraf, want het licht komt nu van de lampen.

Bij een hele outfit draagt het maatje (`mate.js`) de kleren: een gebreid figuur waarvan hoofd, handen en voeten op het toestel worden opgebouwd en waarvan de steken uit `knit.js` en het garen uit `stof.js` komen, met een laagje losse haartjes eroverheen. Het gezicht bestaat uit draden en kralen; een stemming is een rijtje getallen en de ene vloeit over in de andere. `stage.judge(cijfer)` kiest de stemming bij het cijfer van het pasmodel.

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
