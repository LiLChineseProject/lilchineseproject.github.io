"""Focused checks for the historical missed-event title import."""

import unittest

from scripts.build_game_missed_titles import build_titles, parse_source_rows, parse_translations


class MissedTitleImportTest(unittest.TestCase):
    def test_translated_title_ignores_old_punctuation_and_number_markup(self):
        source = '''        event_row("Other", label="harukaspring6", done_flag="harukaspring6", miss_flag="harukaspring6miss", miss_title="Caelum's Cancer"),'''
        translation = '''translate Chinese_E strings:
    old "{color=EF1A1A}{s}Caelum’s Cancer{/s}{/color}"
    new "{color=EF1A1A}{s}26.雕具座之癌{/s}{/color}"
'''
        rows = parse_source_rows(source)
        translated = parse_translations(translation)
        self.assertEqual(build_titles(rows, translated, allowed_fallbacks={}),
                         {"harukaspring6": "雕具座之癌"})

    def test_glitch_title_remains_exact_and_untranslated_one_falls_back(self):
        source = '''        event_row("A", label="tsukasaspring3", done_flag="done", miss_flag="miss", miss_title="WEAK"),
        event_row("B", label="beachsevenkarin1", done_flag="done", miss_flag="miss", miss_title="Closed for the Season"),'''
        translation = '''translate Chinese_E strings:
    old "{color=EF1A1A}{s}WEAK{/s}{/color}"
    new "{color=EF1A1A}--('(———- ¯/—){/color}"
'''
        self.assertEqual(
            build_titles(parse_source_rows(source), parse_translations(translation),
                         allowed_fallbacks={"beachsevenkarin1": "Closed for the Season"}),
            {"tsukasaspring3": "--('(———- ¯/—)",
             "beachsevenkarin1": "Closed for the Season"},
        )

    def test_unreviewed_missing_translation_is_rejected(self):
        source = 'event_row("A", label="new", miss_flag="miss", miss_title="Unknown"),'
        with self.assertRaisesRegex(ValueError, "Unreviewed missing translation"):
            build_titles(parse_source_rows(source), {}, allowed_fallbacks={})


if __name__ == "__main__":
    unittest.main()
