/* Match Tilawa v2 CTC phonemes against the words actually printed on this page.
   Keep evidence local to the current phrase. Silence never moves the cursor. */
const AthkarFollow = (() => {
  const key = (word) =>
    word
      .normalize("NFC")
      .replace(/[^ء-غف-يٱ]/gu, "")
      .replace(/ٱ/g, "ا");
  const skeleton = (phones) =>
    phones
      .replace(/[aiu| ]/g, "")
      .replace(/A/g, "ا")
      .replace(/I/g, "ي")
      .replace(/U/g, "و")
      .replace(/ں/g, "ن")
      .replace(/(.)\1+/gu, "$1");
  function forms(word, lexicon) {
    const written = key(word);
    const phonetic = word
      .normalize("NFC")
      .replace(/ًا|اً/gu, "ن")
      .replace(/ٰ/g, "ا")
      .replace(/ـ/g, "")
      .replace(/[ًٌٍ]/g, "ن")
      .replace(/[^ء-غف-يٱ]/gu, "")
      .replace(/[أإؤئ]/g, "ء")
      .replace(/آ/g, "ءا")
      .replace(/ٱ/g, "ا")
      .replace(/ى/g, "ا")
      .replace(/ة/g, "ت");
    const list = new Set((lexicon[written] || []).map(skeleton));
    list.add(skeleton(phonetic));
    if (phonetic.startsWith("ا") && phonetic.length > 2)
      list.add(phonetic.slice(1));
    if (/^ال/.test(phonetic)) list.add(phonetic.slice(1));
    for (const v of [...list]) {
      if (written.startsWith("ال") && v.startsWith("ل")) list.add("ء" + v);
      if (v.startsWith("ء") && v.length > 2) list.add(v.slice(1));
      if (v.endsWith("ت") && /ة/.test(word)) list.add(v.slice(0, -1) + "ه");
      if (v.endsWith("ن") && /[ًٌٍ]/.test(word)) {
        list.add(v.slice(0, -1));
        list.add(v.slice(0, -1) + "ا");
      }
    }
    return [...list].filter(Boolean);
  }
  function distance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const row = [i + 1];
      for (let j = 0; j < b.length; j++)
        row.push(
          Math.min(
            row[j] + 1,
            prev[j + 1] + 1,
            prev[j] + Number(a[i] !== b[j]),
          ),
        );
      prev = row;
    }
    return prev[b.length];
  }
  const strictSound = (s) =>
    s.replace(/ں/g, "ن").replace(/Iي/g, "iي").replace(/Uو/g, "uو");
  function verseForms(word, reference) {
    const variants = new Set();
    for (const raw of reference[word] || []) {
      const sound = strictSound(raw);
      variants.add(sound);
      // A reciter can resume on a hamzat al-wasl, or join it to the previous word.
      if (word.startsWith("ٱ")) variants.add(sound.replace(/^ء[aiu]/, ""));
      if (sound.endsWith("ن")) {
        variants.add(sound + "i");
        if (/[aiu]ن$/.test(sound)) variants.add(sound.slice(0, -2) + "نi");
      }
      // Word identity is stable across a pause or a short final case vowel.
      if (
        sound.length >= 4 &&
        /[aiu]$/.test(sound) &&
        reference[word].includes(sound.slice(0, -1))
      ) {
        for (const ending of "aiu") variants.add(sound.slice(0, -1) + ending);
      }
    }
    return [...variants];
  }
  // Optional openings are recognized across CTC boundaries. Vowels, length
  // and hamzat al-wasl vary when the words are joined or read after a pause.
  // This normalization applies only to the introduction, never to verse words.
  const introSound = (raw) =>
    raw.replace(/[aiuAIU~ء| ]/g, "").replace(/(.)\1+/gu, "$1");
  function openingForms(...words) {
    return words.reduce(
      (prefixes, variants) => prefixes.flatMap((p) => variants.map((v) => p + v)),
      [""],
    );
  }
  const rahman = ["رحمن", "لرحمن"];
  const rahim = ["رحم", "لرحم", "رحيم", "لرحيم"];
  const basmala = openingForms(["بسم"], ["له"], rahman, rahim);
  const refuge = openingForms(
    ["عذ", "عوذ"], ["بله"], ["من"], ["شيطن", "لشيطن"],
    ["رجم", "لرجم", "رجيم", "لرجيم"],
  );
  const introductions = [...basmala, ...refuge];
  // If the microphone opens mid-phrase before قُل, require the remaining
  // words as evidence. A lone الله can still be an actual word of the surah.
  const shortSurahOpenings = [
    ...introductions,
    ...openingForms(["سم", "م", ""], ["له"], rahman, rahim),
    ...openingForms(rahman, rahim),
  ];
  class Follower {
    constructor(words, lexicon, quran = {}, nextWord = null) {
      const first = key(words[0]?.text || "");
      // In Al-Fatiha the basmala is printed and scored like any other ayah.
      this.introductions = introductions;
      if (first === "بسم") this.introductions = refuge;
      if (first === "قل") this.introductions = shortSurahOpenings;
      this.words = words.map(({ text, verse }) => ({
        verse,
        sounds: verse ? verseForms(text, quran) : forms(text, lexicon),
      }));
      this.index = 0;
      this.mistakes = new Set();
      this.changed = new Set();
      this.matched = new Set();
      this.focus = -1;
      this.opening = nextWord && {
        verse: nextWord.verse,
        sounds: nextWord.verse
          ? verseForms(nextWord.text, quran)
          : forms(nextWord.text, lexicon),
      };
      this.resetInput();
    }
    resetInput(startingMic = false) {
      this.partial = "";
      this.nextPrefix = "";
      this.afterPause = "";
      this.previous = "";
      this.released = null;
      this.looseTail = [];
      this.atOpening = !!this.words[0]?.verse &&
        (this.index === 0 || (startingMic && this.introductions === shortSurahOpenings));
      this.introBuffer = "";
      this.introKey = "";
      this.introTail = false;
      this.reviewNext = -1;
      this.confirmedMismatch = false;
    }
    push(chunk) {
      this.changed.clear();
      this.errorsChanged = false;
      if (this.atOpening) chunk = this.stripIntroduction(chunk);
      for (let i = 0; i < chunk.length; i++) {
        if (this.index === this.words.length) return chunk.slice(i);
        const token = chunk[i];
        if (token !== "|" && token !== " ") {
          this.partial = (this.partial + token).slice(-96);
          this.afterPause = (this.afterPause + token).slice(-96);
          continue;
        }
        const hard = token === "|";
        if (!this.partial) {
          if (hard) this.released = null;
          continue;
        }
        const part = this.partial;
        const word = this.words[this.index];
        if (this.opening && this.index === this.words.length - 1) {
          const normalize = word.verse ? strictSound : skeleton;
          // Fast connected speech can merge the last and first words into
          // one CTC segment. Split it only when both sides match.
          if (!word.sounds.includes(normalize(part))) {
            for (let split = 1; split < part.length; split++) {
              const opening = part.slice(split);
              if (
                word.sounds.includes(normalize(part.slice(0, split))) &&
                (this.isNextOpening(opening) ||
                  (this.opening.verse && /^(ب|بس)$/u.test(introSound(opening))))
              ) {
                this.accept(this.index, 1);
                return opening + chunk.slice(i);
              }
            }
          }
        }
        // A wrong final word stays available for correction. Recognizing the
        // next opening hands the entire acoustic word to the next reader.
        if (
          this.index === this.words.length - 1 &&
          (this.confirmedMismatch ||
            (this.focus === this.index && this.mistakes.has(this.index)))
        ) {
          const attempts = [part, this.afterPause].filter(Boolean);
          const normalize = word.verse ? strictSound : skeleton;
          const opening = attempts.find((s) => this.isNextOpening(s));
          if (
            opening &&
            !attempts.some((s) => word.sounds.includes(normalize(s)))
          ) {
            this.index++;
            return opening + chunk.slice(i);
          }
        }
        const accepted = word.verse
          ? this.checkVerse(hard)
          : this.followDhikr(hard);
        if (this.nextPrefix) {
          // The acoustic separator fell inside the next word. Its leading
          // phones have been heard, but the word itself is still in progress.
          const prefix = this.nextPrefix;
          this.nextPrefix = "";
          if (this.index === this.words.length)
            return prefix + chunk.slice(i + 1);
          this.partial = this.afterPause = prefix;
          continue;
        }
        if (accepted || hard) this.partial = "";
        this.afterPause = "";
        this.previous = hard && !accepted ? part : "";
        if (hard) this.released = null;
        else if (accepted)
          this.released = {
            sound: strictSound(part),
            variants: this.words[this.focus]?.sounds || [],
          };
      }
      return "";
    }
    isNextOpening(part) {
      if (!this.opening) return false;
      const sound = strictSound(part);
      return (
        this.opening.sounds.includes(
          this.opening.verse ? sound : skeleton(part),
        ) ||
        (this.opening.verse && this.isIntroStart(part))
      );
    }
    isIntroStart(part) {
      const heard = introSound(part);
      return /^(بسم|عو?ذ)/u.test(heard) &&
        introductions.some((phrase) => phrase.startsWith(heard) || heard.startsWith(phrase));
    }
    stripIntroduction(chunk) {
      for (let i = 0; i < chunk.length; i++) {
        const phone = chunk[i];
        if (this.introTail && /[aiuAIU~| ]/.test(phone)) continue;
        this.introTail = false;
        if (!this.introBuffer && (phone === "|" || phone === " ")) continue;
        this.introBuffer += phone;
        const consonant = introSound(phone);
        if (consonant && !this.introKey.endsWith(consonant)) {
          this.introKey += consonant;
          if (this.introductions.includes(this.introKey)) {
            this.introBuffer = this.introKey = "";
            this.introTail = true;
            if (this.index > 0) this.reviewNext = 0;
            continue;
          }
        }
        if (
          this.introBuffer.length >= 144 ||
          !this.introductions.some((phrase) => phrase.startsWith(this.introKey))
        ) {
          // An ambiguous start was verse audio after all. Replay it verbatim,
          // including separators, so ordinary matching and errors still work.
          const verse = this.introBuffer + chunk.slice(i + 1);
          this.atOpening = false;
          this.introBuffer = this.introKey = "";
          return verse;
        }
      }
      return "";
    }
    flag(i) {
      this.changed.add(i);
      if (!this.mistakes.has(i)) {
        this.mistakes.add(i);
        this.errorsChanged = true;
      }
    }
    accept(start, count) {
      for (let i = this.index; i < start; i++) {
        if (this.words[i].verse) this.flag(i);
      }
      for (let i = start; i < start + count; i++) {
        this.changed.add(i);
        this.matched.add(i);
        if (this.mistakes.delete(i)) this.errorsChanged = true;
      }
      this.focus = start + count - 1;
      this.index = Math.max(this.index, start + count);
      this.resetInput();
      if (this.focus + 1 < this.index) this.reviewNext = this.focus + 1;
      return true;
    }
    checkVerse(hard) {
      const expected = this.words[this.index].sounds;
      const parts = [this.partial, this.previous + this.partial];
      // A second attempt can follow a pause without an explicit CTC separator.
      if (this.mistakes.size && this.afterPause) parts.push(this.afterPause);
      const heard = parts.map(strictSound);
      const matches = (i) =>
        this.words[i]?.verse &&
        heard.some((s) => this.words[i].sounds.includes(s));
      if (this.reviewNext >= 0 && matches(this.reviewNext))
        return this.accept(this.reviewNext, 1);
      if (heard.some((s) => expected.includes(s)))
        return this.accept(this.index, 1);
      // A long pause can split the final consonant and its release (e.g. س ... سِ).
      if (
        this.released &&
        (heard[0] === this.released.sound.at(-1) ||
          this.released.variants.includes(this.released.sound + heard[0]) ||
          /^[aiu]$/.test(heard[0]) ||
          (heard[0].length === 2 &&
            heard[0][0] === this.released.sound.at(-1) &&
            /[aiu]/.test(heard[0][1])))
      ) {
        this.released = null;
        return true;
      }
      const prefix = heard[0].replace(/I$/, "i").replace(/U$/, "u");
      if (
        !hard &&
        expected.some((s) => s.startsWith(prefix) || s.startsWith(heard[0]))
      )
        return false;

      // A correction behind the cursor changes that occurrence only. Normal
      // forward reading has priority when the expected word is repeated.
      for (const i of this.mistakes) {
        if (i < this.index && matches(i)) return this.accept(i, 1);
      }
      const limit = Math.min(this.index + 9, this.words.length);
      for (let i = this.index + 1; i < limit && this.words[i].verse; i++) {
        if (matches(i)) return this.accept(i, 1);
      }
      // A reader may restart the ayah to reach the word they want to correct.
      for (const error of this.mistakes) {
        for (
          let i = Math.min(error - 1, this.index - 1);
          i >= 0 && this.words[i].verse;
          i--
        ) {
          if (this.matched.has(i) && matches(i)) return this.accept(i, 1);
        }
      }
      // A soft pause can split a correction. Wait for its remaining phones
      // before assigning a new error at the forward cursor.
      if (
        !hard &&
        [...this.mistakes, this.reviewNext].some((i) =>
          this.words[i]?.sounds.some(
            (s) => s.startsWith(heard[0]) || s.startsWith(prefix),
          ),
        )
      )
        return false;
      if (
        hard &&
        this.confirmedMismatch &&
        this.previous &&
        this.previous !== this.partial &&
        this.words[this.index + 1]?.verse
      )
        this.index++;
      this.flag(this.index);
      this.focus = this.index;
      if (hard) this.confirmedMismatch = true;
      return false;
    }
    followDhikr(hard) {
      const parts = [...this.looseTail, this.partial].slice(-6);
      const heard = parts
        .map((_, i) => skeleton(parts.slice(i).join("")))
        .filter(Boolean);
      const limit = Math.min(this.index + 9, this.words.length);
      const lastSound = heard.at(-1) || "";
      const expected = this.words[this.index];
      const next = this.words[this.index + 1] || this.opening;
      if (next && !expected.sounds.includes(lastSound)) {
        for (let i = 1; i < this.partial.length; i++) {
          if (!/[ء-يں]/u.test(this.partial[i])) continue;
          const prefix = this.partial.slice(i);
          const start = next.verse ? strictSound(prefix) : skeleton(prefix);
          if (
            expected.sounds.includes(skeleton(this.partial.slice(0, i))) &&
            next.sounds.some(
              (s) => s.length > start.length && s.startsWith(start),
            )
          ) {
            this.accept(this.index, 1);
            this.nextPrefix = prefix;
            return true;
          }
        }
      }
      if (!this.words[this.index].sounds.includes(lastSound)) {
        const sounds = [
          this.partial,
          this.previous + this.partial,
          this.afterPause,
        ].map(strictSound);
        for (const i of this.mistakes) {
          if (
            i < this.index &&
            sounds.some((s) => this.words[i].sounds.includes(s))
          )
            return this.accept(i, 1);
        }
      }
      for (let start = this.index; start < limit; start++) {
        if (start > this.index && !hard) break;
        // A CTC boundary sometimes splits the last consonant of a word
        // into the next acoustic word. Give that nearer reading priority.
        if (
          start > this.index &&
          lastSound.length >= 2 &&
          this.words[start - 1].sounds.some(
            (s) => s.startsWith(lastSound) && s !== lastSound,
          )
        )
          break;
        if (this.words[start].verse) {
          // Optional prose may lead into a verse. Only that verse's first word can resume tracking.
          if (this.words[start].sounds.includes(strictSound(this.partial)))
            return this.accept(start, 1);
          break;
        }
        let phrases = [""];
        for (
          let end = start;
          end < Math.min(start + 3, limit) && !this.words[end].verse;
          end++
        ) {
          const endings = this.words[end].sounds;
          phrases = phrases
            .flatMap((p) => endings.map((e) => p + e))
            .slice(0, 160);
          for (const actual of heard) {
            if (start > this.index && actual.length < 3 && end === start)
              continue;
            if (
              end > start &&
              (!endings.some((s) => actual.endsWith(s.slice(-2))) ||
                !this.words[start].sounds.some((s) =>
                  actual.startsWith(s.slice(0, 2)),
                ))
            )
              continue;
            if (
              phrases.some((p) => {
                const tolerance = Math.floor(
                  p.length * (start === this.index ? 0.25 : 0.16),
                );
                return (
                  !(actual.length < p.length && p.startsWith(actual)) &&
                  Math.abs(actual.length - p.length) <= tolerance &&
                  distance(p, actual) <= tolerance
                );
              })
            )
              return this.accept(start, end - start + 1);
          }
        }
      }
      // For a longer omission, re-anchor on three successive acoustic words.
      // Never jump over a Quranic word in a mixed entry.
      if (hard && parts.length >= 3) {
        const phrase = parts.slice(-3).map(skeleton);
        if (phrase.every(Boolean) && phrase.join("").length >= 7) {
          for (
            let i = Math.max(0, this.index - 3);
            i + 2 < this.words.length;
            i++
          ) {
            if (this.words[i].verse && i >= this.index) break;
            if (
              phrase.every(
                (s, j) =>
                  !this.words[i + j].verse &&
                  this.words[i + j].sounds.includes(s),
              )
            ) {
              if (i >= this.index) return this.accept(i, 3);
              break;
            }
          }
        }
      }
      // The final short word of a dhikr can lose its last phone before silence.
      if (hard && this.index > 0 && this.index === this.words.length - 1) {
        const last = skeleton(this.partial);
        if (
          last.length >= 2 &&
          this.words[this.index].sounds.some(
            (s) => s.length === last.length + 1 && s.startsWith(last),
          )
        ) {
          return this.accept(this.index, 1);
        }
      }
      if (hard) this.looseTail = parts;
      if (hard && this.index === this.words.length - 1)
        this.confirmedMismatch = true;
      return false;
    }
  }
  return { Follower, key };
})();
if (typeof module !== "undefined") module.exports = AthkarFollow;
