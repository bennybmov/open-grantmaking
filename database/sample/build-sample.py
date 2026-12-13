#!/usr/bin/env python3
"""Write sample-example.sql and sample-riverbend.sql: two funders on the same schema with different configuration.

    python3 database/sample/build-sample.py
"""
import pathlib, sys
here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))
import example_foundation, riverbend
example_foundation.build().write(here / "sample-example.sql")
riverbend.build().write(here / "sample-riverbend.sql")
print("sample-example.sql and sample-riverbend.sql written")
