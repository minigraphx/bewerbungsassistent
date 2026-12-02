"""The canton of a postcode (#462): jobscout24 no longer searches by postcode, the app gives it the cantons instead.

The table comes from swisstopo's official list of places with their postcodes; the postcodes here are public ones.
"""
import postcode_canton_table
import postcode_cantons


def test_a_postcode_gives_its_canton():
    assert postcode_cantons.cantons_of("3600") == ("BE",)
    assert postcode_cantons.cantons_of(" 4500 ") == ("SO",)
    assert postcode_cantons.cantons_of("1000") == ("VD",)


def test_a_postcode_across_cantons_gives_each_of_them():
    assert set(postcode_cantons.cantons_of("6010")) == {"LU", "NW", "OW"}
    assert set(postcode_cantons.cantons_of("4052")) == {"BS", "BL"}


def test_a_po_box_postcode_takes_the_canton_its_three_digit_neighbours_share():
    assert postcode_cantons.cantons_of("3000") == ("BE",)
    assert postcode_cantons.cantons_of("8000") == ("ZH",)
    assert postcode_cantons.cantons_of("2500") == ("BE",)
    assert postcode_cantons.cantons_of("4000") == ("BS",)
    assert "3000" not in postcode_cantons._BY_POSTCODE, "the fallback, not the list, gives 3000"


def test_an_invented_postcode_not_ending_in_00_gets_no_canton_from_its_neighbours():
    # #464: 3094 and 4498 are in no list, though every listed 309x lies in BE and every 449x in BL
    for invented, canton in (("3094", "BE"), ("4498", "BL")):
        assert invented not in postcode_cantons._BY_POSTCODE
        assert postcode_cantons._BY_PREFIX[invented[:3]] == (canton,)
        assert postcode_cantons.cantons_of(invented) == (), invented
    assert postcode_cantons.cantons_for(["3600", "3094"]) == (("BE",), ("3094",))


def test_a_postcode_with_the_country_prefix_reads_as_the_postcode():
    # #464: «CH-3011» as on a letter
    for written in ("CH-3011", "CH 3011", "ch-3011", " CH3011 ", "CH - 3011"):
        assert postcode_cantons.cantons_of(written) == ("BE",), written
    assert postcode_cantons.cantons_of("CH-3000") == ("BE",)
    assert postcode_cantons.cantons_of("CH-9999") == ()
    assert postcode_cantons.cantons_for(["CH-3011", "CH 4500", "CH-9999"]) == (("BE", "SO"), ("CH-9999",))


def test_a_postcode_whose_three_digit_neighbours_lie_in_several_cantons_gives_no_canton():
    assert "1086" not in postcode_cantons._BY_POSTCODE
    assert {canton for code, cantons in postcode_cantons._BY_POSTCODE.items() if code.startswith("108")
            for canton in cantons} == {"FR", "VD"}
    assert postcode_cantons.cantons_of("1086") == ()


def test_a_postcode_without_known_neighbours_or_of_another_form_gives_no_canton():
    for unknown in ("9990", "9999", "36", "36000", "", "Bern", "30a0"):
        assert postcode_cantons.cantons_of(unknown) == (), unknown


def test_several_postcodes_give_each_canton_once_in_order_and_name_the_unknown_ones():
    found = postcode_cantons.cantons_for(["3600", "3011", "4500", "9999", "8000", "1086", "3000", "3600"])
    assert found == (("BE", "SO", "ZH"), ("9999", "1086"))
    assert postcode_cantons.cantons_for([]) == ((), ())


def test_the_table_holds_every_canton_and_only_four_digit_postcodes():
    assert sorted(postcode_canton_table.POSTCODES) == sorted(postcode_cantons.CANTONS)
    codes = [code for listed in postcode_canton_table.POSTCODES.values() for code in listed.split()]
    assert all(len(code) == 4 and code.isdigit() for code in codes)
    assert len(set(codes)) == 3177
