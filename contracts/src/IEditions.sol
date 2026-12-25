// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

/// @notice The price goes from `price` to `endPrice` between `start` and `fallsUntil` and stays there until `expiry`
struct Terms {
  uint96 price;
  uint96 endPrice;
  uint48 start;
  uint48 fallsUntil;
  uint48 expiry;
}

/// @notice A collection that makes copies of a work when the market has sold them
interface IEditions {
  function mintCopies(address to, uint256 editionId, uint256 count) external returns (uint256 firstTokenId);
}

interface IEditionMarket {
  function listEdition(address collection, uint256 editionId, Terms calldata terms) external;
}
