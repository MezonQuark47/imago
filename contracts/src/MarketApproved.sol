// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';

/// @title MarketApproved
/// @notice Lets the market move a holder's tokens without an approval first, until the holder revokes it
abstract contract MarketApproved is ERC721 {
  address public immutable market;

  mapping(address holder => bool) private _revoked;

  constructor(address market_) {
    market = market_;
  }

  function isApprovedForAll(address holder, address operator) public view virtual override returns (bool) {
    return operator == market ? !_revoked[holder] : super.isApprovedForAll(holder, operator);
  }

  function _setApprovalForAll(address holder, address operator, bool approved) internal virtual override {
    super._setApprovalForAll(holder, operator, approved);
    if (operator == market) _revoked[holder] = !approved;
  }
}
