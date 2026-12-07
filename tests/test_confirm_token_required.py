"""The shared confirmation store must explicitly authorize gated operations."""

import unittest

from src.utils.confirm_tokens import ConfirmTokenStore, plain_error


class RequiredConfirmTokenTests(unittest.TestCase):
    def test_requires_one_valid_token_to_redeem_an_approval(self):
        store = ConfirmTokenStore(err=plain_error, required=lambda: True)
        action = "test.approve"
        params = {"item": "fixture"}
        token = store.issue(action=action, params=params, preview={})["confirm_token"]

        refused = store.consume(action=action, params=params)
        self.assertEqual(refused["code"], "CONFIRM_TOKEN_INVALID")

        refused = store.consume(action=action, params={**params, "confirm_token": "unrecognized"})
        self.assertEqual(refused["code"], "CONFIRM_TOKEN_INVALID")

        self.assertIsNone(store.consume(action=action, params={**params, "confirm_token": token}))
        refused = store.consume(action=action, params={**params, "confirm_token": token})
        self.assertEqual(refused["code"], "CONFIRM_TOKEN_INVALID")
