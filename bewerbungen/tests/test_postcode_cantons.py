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


def test_a_postcode_the_list_does_not_have_gives_no_canton():
    for unknown in ("3000", "8000", "9999", "1111", "36", "36000", "", "Bern"):
        assert postcode_cantons.cantons_of(unknown) == (), unknown


def test_several_postcodes_give_each_canton_once_in_order_and_name_the_unknown_ones():
    found = postcode_cantons.cantons_for(["3600", "3011", "4500", "9999", "3000", "3600"])
    assert found == (("BE", "SO"), ("9999", "3000"))
    assert postcode_cantons.cantons_for([]) == ((), ())


def test_the_table_holds_every_canton_and_only_four_digit_postcodes():
    assert sorted(postcode_canton_table.POSTCODES) == sorted(postcode_cantons.CANTONS)
    codes = [code for listed in postcode_canton_table.POSTCODES.values() for code in listed.split()]
    assert all(len(code) == 4 and code.isdigit() for code in codes)
    assert len(set(codes)) == 3177
